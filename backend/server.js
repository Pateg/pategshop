require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
const paystack = require('./paystack');
const app = express();
app.use(cors());

// IMPORTANT: webhook needs the RAW body for signature check — must come BEFORE express.json()
app.use('/webhook/paystack', express.raw({ type: 'application/json' }));
app.use(express.json());
app.use(express.static('public'));

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL && process.env.DATABASE_URL.includes('supabase') ? { rejectUnauthorized: false } : false
});

// Paystack columns (safe to run every startup)
pool.query("ALTER TABLE orders ADD COLUMN IF NOT EXISTS paystack_reference TEXT UNIQUE, ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'pending', ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ").catch(e=>console.error('paystack migration',e.message));

app.get('/api/health', async (req, res) => {
  try { await pool.query('SELECT 1'); res.json({ ok: true, db: 'connected' }); }
  catch (e) { console.error('HEALTH DB ERROR', e); res.status(500).json({ ok: false, error: e.message, code: e.code, errors: (e.errors||[]).map(x=>x.message||x.code) }); }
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

// ---- Existing order flow (Pay on Delivery / manual) — unchanged ----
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

// ================= PAYSTACK =================
// 1) Start payment: creates a PENDING order, returns Paystack checkout URL.
//    Cart comes from the frontend (localStorage), same shape as /api/orders: [{id, price, quantity}]
//    SECURITY: prices are re-checked against the DB — frontend prices are never trusted.
app.post('/api/checkout/paystack', async (req, res) => {
  const { customer_name, email, phone, address, items } = req.body;
  if (!customer_name || !email || !phone || !address || !items || !items.length) return res.status(400).json({ ok: false, error: 'Missing details' });
  if (!process.env.PAYSTACK_SECRET_KEY) return res.status(500).json({ ok: false, error: 'PAYSTACK_SECRET_KEY not set on server' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Re-price from DB
    const ids = items.map(i => Number(i.id));
    const { rows: products } = await client.query('SELECT id, price FROM products WHERE id = ANY($1)', [ids]);
    const priceMap = {}; products.forEach(p => priceMap[p.id] = Number(p.price));
    let total = 0;
    const safeItems = [];
    for (const it of items) {
      const price = priceMap[Number(it.id)];
      if (price === undefined) throw new Error('Product not found: ' + it.id);
      const qty = Number(it.quantity);
      if (!qty || qty < 1) throw new Error('Invalid quantity');
      total += price * qty;
      safeItems.push({ id: Number(it.id), quantity: qty, price });
    }
    if (total <= 0) throw new Error('Invalid total');
    total += total>=100000?0:2500; // delivery, matches frontend
    const reference = 'PATEG-' + Date.now() + '-' + Math.floor(Math.random() * 10000);
    const o = await client.query(
      "INSERT INTO orders(customer_name, phone, address, payment_method, total, payment_status, paystack_reference) VALUES($1,$2,$3,'Paystack',$4,'pending',$5) RETURNING *",
      [customer_name, phone, address, total, reference]
    );
    const orderId = o.rows[0].id;
    for (const it of safeItems) {
      await client.query('INSERT INTO order_items(order_id, product_id, quantity, price) VALUES($1,$2,$3,$4)', [orderId, it.id, it.quantity, it.price]);
    }
    await client.query('COMMIT');
    // Stock is only reduced AFTER payment succeeds (in verify + webhook) — see markPaid below.
    const baseUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
    const data = await paystack.initialize({
      email,
      amountKobo: Math.round(total * 100),
      reference,
      callback_url: `${baseUrl}/payment/verify?reference=${reference}`,
      metadata: { order_id: orderId, customer_name, phone }
    });
    res.json({ ok: true, authorization_url: data.authorization_url, reference, order_id: orderId, total });
  } catch (e) { await client.query('ROLLBACK'); console.error(e); res.status(500).json({ ok: false, error: e.message }); }
  finally { client.release(); }
});

// Helper: mark paid + reduce stock once only (idempotent — safe to call from verify AND webhook)
async function markPaid(reference) {
  const { rows } = await pool.query('SELECT * FROM orders WHERE paystack_reference = $1', [reference]);
  if (!rows.length) return false;
  const order = rows[0];
  if (order.payment_status === 'paid') return true; // already handled
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("UPDATE orders SET payment_status='paid', paid_at=NOW() WHERE id=$1", [order.id]);
    const { rows: items } = await client.query('SELECT product_id, quantity FROM order_items WHERE order_id=$1', [order.id]);
    for (const it of items) await client.query('UPDATE products SET stock = stock - $1 WHERE id = $2', [it.quantity, it.product_id]);
    await client.query('COMMIT');
    return true;
  } catch (e) { await client.query('ROLLBACK'); throw e; }
  finally { client.release(); }
}

// 2) Paystack redirects here after payment
app.get('/payment/verify', async (req, res) => {
  try {
    const data = await paystack.verify(req.query.reference);
    if (data && data.status === 'success') {
      await markPaid(req.query.reference);
      return res.redirect('/success.html?reference=' + encodeURIComponent(req.query.reference));
    }
    res.redirect('/checkout.html?payment=failed');
  } catch (e) { console.error(e); res.redirect('/checkout.html?payment=error'); }
});

// 3) Webhook — primary truth (fires even if customer closes tab before redirect)
app.post('/webhook/paystack', async (req, res) => {
  try {
    const sig = req.headers['x-paystack-signature'];
    if (!paystack.verifyWebhookSignature(req.body, sig)) return res.sendStatus(401);
    const event = JSON.parse(req.body.toString());
    if (event.event === 'charge.success') await markPaid(event.data.reference);
    res.sendStatus(200);
  } catch (e) { console.error(e); res.sendStatus(500); }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Pateg Shop running on port ${PORT}`));
