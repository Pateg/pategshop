require('dotenv').config();
const { Pool } = require('pg');
const fs = require('fs');
console.log('folder:', process.cwd());
console.log('.env here?', fs.existsSync('.env'));
const u = process.env.DATABASE_URL || '';
console.log('DATABASE_URL set?', !!u);
(async () => {
  const p = new Pool({ connectionString: u || undefined, ssl: u.includes('supabase') ? { rejectUnauthorized: false } : false, connectionTimeoutMillis: 8000 });
  try { await p.query('SELECT 1'); console.log('CONNECTED'); }
  catch (e) { console.log('FAILED:', e.message); }
  finally { await p.end(); }
})();
