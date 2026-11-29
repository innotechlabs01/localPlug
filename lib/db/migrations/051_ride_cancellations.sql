-- Migration: Create ride cancellations table for tracking cancellations
-- Created: 2026-11-29

CREATE TABLE IF NOT EXISTS ride_cancellations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  driver_id INTEGER NULL,
  customer_id INTEGER NULL,
  reason TEXT,
  refund_percentage INTEGER DEFAULT 0,
  refund_amount_cents INTEGER DEFAULT 0,
  refund_transaction_id TEXT,
  customer_name TEXT,
  customer_email TEXT,
  customer_phone TEXT,
    driver_name TEXT,
  driver_phone TEXT,
  package_name TEXT,
  package_price DECIMAL(10,2),
  arrival_date TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (order_id) REFERENCES orders(id),
  FOREIGN KEY (driver_id) REFERENCES drivers(id)
);

CREATE INDEX IF NOT EXISTS idx_ride_cancellations_order_id ON ride_cancellations(order_id);
CREATE INDEX IF NOT EXISTS idx_ride_cancellations_driver_id ON ride_cancellations(driver_id);
CREATE INDEX IF NOT EXISTS idx_ride_cancellations_customer_id ON ride_cancellations(customer_id);
CREATE INDEX IF NOT EXISTS idx_ride_cancellations_created_at ON ride_cancellations(created_at);
