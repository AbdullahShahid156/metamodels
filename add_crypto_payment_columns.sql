-- Add cryptocurrency payment tracking columns to purchases table
ALTER TABLE purchases 
ADD COLUMN IF NOT EXISTS tx_hash TEXT UNIQUE,
ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'pending',
ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'fiat',
ADD COLUMN IF NOT EXISTS amount_wei NUMERIC;

-- Create an index for faster lookups on transactions
CREATE INDEX IF NOT EXISTS idx_purchases_tx_hash ON purchases(tx_hash);
