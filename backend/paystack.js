const crypto = require('crypto');
const SECRET = process.env.PAYSTACK_SECRET_KEY;
const BASE = 'https://api.paystack.co';
async function call(path, method = 'GET', body) {
  const r = await fetch(BASE + path, { method, headers: { Authorization: `Bearer ${SECRET}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json();
  if (!j.status) throw new Error(j.message || 'Paystack error');
  return j.data;
}
async function initialize({ email, amountKobo, reference, callback_url, metadata }) {
  return call('/transaction/initialize', 'POST', { email, amount: amountKobo, reference, callback_url, metadata });
}
async function verify(reference) { return call(`/transaction/verify/${encodeURIComponent(reference)}`); }
function verifyWebhookSignature(rawBody, signature) {
  const h = crypto.createHmac('sha512', SECRET).update(rawBody).digest('hex');
  return h === signature;
}
module.exports = { initialize, verify, verifyWebhookSignature };
