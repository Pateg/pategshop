1. Paystack Dashboard > Settings > API Keys & Webhooks: copy Secret Key (test first, then live) and set webhook URL to https://YOUR-DOMAIN/webhook/paystack
2. In Render / .env: PAYSTACK_SECRET_KEY=sk_test_...  PAYSTACK_PUBLIC_KEY=pk_test_...  APP_URL=https://YOUR-DOMAIN
3. npm install (no new deps - uses native fetch + crypto)
4. See SERVER-SNIPPET.js - paste routes into server.js, replace cart-total logic if needed.
5. See CHECKOUT-SNIPPET.html - replace your checkout button handler.
NEVER trust frontend success alone - only verify() or charge.success marks paid.
