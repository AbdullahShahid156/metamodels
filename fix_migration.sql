-- Manually create the missing columns
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS platform_commission_wei NUMERIC DEFAULT 0;
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS seller_payout_wei NUMERIC DEFAULT 0;
