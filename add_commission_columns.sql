-- Add commission tracking columns to purchases table
ALTER TABLE purchases 
ADD COLUMN IF NOT EXISTS platform_commission_wei NUMERIC DEFAULT 0,
ADD COLUMN IF NOT EXISTS seller_payout_wei NUMERIC DEFAULT 0;
