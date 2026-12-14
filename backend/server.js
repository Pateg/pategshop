require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static('public'));
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL && process.env.DATABASE_URL.includes('supabase') ? { rejectUnauthorized: false } : false
});
app.get('/api/health', async (req, res) => {
  try { await pool.query('SELECT 1'); res.json({ ok: true, db: 'connected' }); }
  catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});
app.get('/api/products', async (req, res) => {
  try {
    const { category, search } = req.query;
    let sql = 'SELECT * FROM products WHERE 1=1';
    const p = [];
    if (category && category !== 'All') { p.push(category); sql += ` AND category = $${p.length}`; }
    if (search) { p.push(`%${search}%`); sql += ` AND name ILIKE $${p.length}`; }
    sql += ' ORDER BY id';
    const { rows } = await pool.query(sql, p);
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});
app.post('/api/orders', async (req, res) => {
  const { customer_name, phone, address, payment_method, items } = req.body;
  if (!customer_name || !phone || !address || !items || !items.length) return res.status(400).json({ error: 'Missing details' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const total = items.reduce((s, i) => s + Number(i.price) * Number(i.quantity), 0);
    const o = await client.query('INSERT INTO orders(customer_name, phone, address, payment_method, total) VALUES($1,$2,$3,$4,$5) RETURNING *', [customer_name, phone, address, payment_method || 'Pay on Delivery', total]);
    for (const it of items) {
      await client.query('INSERT INTO order_items(order_id, product_id, quantity, price) VALUES($1,$2,$3,$4)', [o.rows[0].id, it.id, it.quantity, it.price]);
      await client.query('UPDATE products SET stock = stock - $1 WHERE id = $2', [it.quantity, it.id]);
    }
    await client.query('COMMIT');
    res.status(201).json(o.rows[0]);
  } catch (e) { await client.query('ROLLBACK'); res.status(500).json({ error: e.message }); }
  finally { client.release(); }
});
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Pateg Shop running on port ${PORT}`));
