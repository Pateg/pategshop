Pateg Shop Backend
Setup in Termux
npm install
cp .env.example .env (then paste your Supabase DATABASE_URL)
psql $DATABASE_URL -f schema.sql
npm start
Test
GET http://localhost:3000/api/health
GET http://localhost:3000/api/products
POST http://localhost:3000/api/orders
Put your frontend in public/index.html - it is served automatically.

