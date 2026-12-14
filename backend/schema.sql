-- Pateg Shop - PostgreSQL Schema
-- Run: psql $DATABASE_URL -f schema.sql

CREATE TABLE IF NOT EXISTS products (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  price NUMERIC NOT NULL,
  category TEXT NOT NULL,
  image TEXT,
  rating NUMERIC DEFAULT 4.5,
  stock INT DEFAULT 50,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  address TEXT NOT NULL,
  payment_method TEXT DEFAULT 'Pay on Delivery',
  total NUMERIC NOT NULL,
  status TEXT DEFAULT 'pending',
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_items (
  id SERIAL PRIMARY KEY,
  order_id INT REFERENCES orders(id) ON DELETE CASCADE,
  product_id INT REFERENCES products(id),
  quantity INT NOT NULL,
  price NUMERIC NOT NULL
);

-- Seed products
INSERT INTO products (name, price, category, rating, stock) VALUES
('Wireless Headphones', 45000, 'Electronics', 4.8, 50),
('Smart Watch', 65000, 'Electronics', 4.7, 40),
('Bluetooth Speaker', 32000, 'Electronics', 4.6, 60),
('Sneakers', 38000, 'Fashion', 4.6, 80),
('Ankara Dress', 28000, 'Fashion', 4.9, 30),
('Leather Handbag', 42000, 'Fashion', 4.7, 25),
('Ceramic Dinner Set', 55000, 'Home', 4.8, 20),
('LED Desk Lamp', 18000, 'Home', 4.5, 70),
('Vitamin C Serum', 15000, 'Beauty', 4.7, 90),
('Hair Growth Oil', 12000, 'Beauty', 4.6, 100)
ON CONFLICT DO NOTHING;
