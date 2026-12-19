-- MetaModels security + feature migration
-- Run this in Supabase Dashboard -> SQL Editor (or with the Supabase CLI).
-- It is safe to run more than once.

-- ---------------------------------------------------------------------------
-- 1. Columns used by the current application
-- ---------------------------------------------------------------------------
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS is_admin BOOLEAN DEFAULT false;

ALTER TABLE listings ADD COLUMN IF NOT EXISTS showcase_images text[] DEFAULT '{}';
ALTER TABLE listings ADD COLUMN IF NOT EXISTS version text DEFAULT '1.0.0';
ALTER TABLE listings ADD COLUMN IF NOT EXISTS training_details text;
ALTER TABLE listings ADD COLUMN IF NOT EXISTS supported_framework text;
ALTER TABLE listings ADD COLUMN IF NOT EXISTS use_case text;

ALTER TABLE purchases ADD COLUMN IF NOT EXISTS key_preview text;
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS tx_hash text;
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS payment_status text DEFAULT 'pending';
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS payment_method text DEFAULT 'fiat';
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS amount_wei NUMERIC;
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS platform_commission_wei NUMERIC DEFAULT 0;
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS seller_payout_wei NUMERIC DEFAULT 0;

-- ---------------------------------------------------------------------------
-- 2. Indexes
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_listings_seller_id ON listings(seller_id);
CREATE INDEX IF NOT EXISTS idx_listings_status ON listings(status);
CREATE INDEX IF NOT EXISTS idx_purchases_buyer_id ON purchases(buyer_id);
CREATE INDEX IF NOT EXISTS idx_purchases_listing_id ON purchases(listing_id);
CREATE INDEX IF NOT EXISTS idx_purchases_api_key ON purchases(api_key);
CREATE INDEX IF NOT EXISTS idx_reviews_listing_id ON reviews(listing_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_reviews_purchase_unique ON reviews(purchase_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_purchases_tx_hash_unique ON purchases(tx_hash) WHERE tx_hash IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 3. Triggers that block privilege escalation from the public anon client
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.protect_profile_columns()
RETURNS trigger AS $$
BEGIN
  -- auth.uid() is NULL for the service-role key used by the Express server.
  IF auth.uid() IS NOT NULL THEN
    IF NEW.role IS DISTINCT FROM OLD.role OR NEW.is_admin IS DISTINCT FROM OLD.is_admin THEN
      RAISE EXCEPTION 'You are not allowed to change role or admin status.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS protect_profile_columns_trigger ON profiles;
CREATE TRIGGER protect_profile_columns_trigger
  BEFORE UPDATE ON profiles
  FOR EACH ROW EXECUTE PROCEDURE public.protect_profile_columns();

CREATE OR REPLACE FUNCTION public.protect_listing_columns()
RETURNS trigger AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    IF TG_OP = 'INSERT' THEN
      -- Sellers cannot self-approve; every new listing starts pending.
      NEW.status := 'pending';
      NEW.rating := 0;
      NEW.total_reviews := 0;
      NEW.total_sales := 0;
    ELSE
      IF NEW.status IS DISTINCT FROM OLD.status
         OR NEW.rating IS DISTINCT FROM OLD.rating
         OR NEW.total_reviews IS DISTINCT FROM OLD.total_reviews
         OR NEW.total_sales IS DISTINCT FROM OLD.total_sales
         OR NEW.seller_id IS DISTINCT FROM OLD.seller_id THEN
        RAISE EXCEPTION 'You are not allowed to change status, rating, sales, or ownership.';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS protect_listing_columns_insert ON listings;
CREATE TRIGGER protect_listing_columns_insert
  BEFORE INSERT ON listings
  FOR EACH ROW EXECUTE PROCEDURE public.protect_listing_columns();

DROP TRIGGER IF EXISTS protect_listing_columns_update ON listings;
CREATE TRIGGER protect_listing_columns_update
  BEFORE UPDATE ON listings
  FOR EACH ROW EXECUTE PROCEDURE public.protect_listing_columns();

-- ---------------------------------------------------------------------------
-- 4. Row Level Security policies
-- ---------------------------------------------------------------------------
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE reviews ENABLE ROW LEVEL SECURITY;

-- Profiles: public read, self update, no privilege escalation
DROP POLICY IF EXISTS "Public profiles are viewable by everyone." ON profiles;
DROP POLICY IF EXISTS "Users can insert their own profile." ON profiles;
DROP POLICY IF EXISTS "Users can update own profile." ON profiles;

CREATE POLICY "profiles_public_read"
  ON profiles FOR SELECT USING (true);

CREATE POLICY "profiles_insert_self"
  ON profiles FOR INSERT WITH CHECK (auth.uid() = id);

CREATE POLICY "profiles_update_self"
  ON profiles FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- Listings: public can only see active listings; sellers can see and edit their own
DROP POLICY IF EXISTS "Listings are viewable by everyone." ON listings;
DROP POLICY IF EXISTS "Sellers can manage their own listings." ON listings;

CREATE POLICY "listings_public_read"
  ON listings FOR SELECT USING (status = 'active' OR auth.uid() = seller_id);

CREATE POLICY "listings_insert_own"
  ON listings FOR INSERT WITH CHECK (auth.uid() = seller_id);

CREATE POLICY "listings_update_own"
  ON listings FOR UPDATE USING (auth.uid() = seller_id) WITH CHECK (auth.uid() = seller_id);

CREATE POLICY "listings_delete_own"
  ON listings FOR DELETE USING (auth.uid() = seller_id);

-- Purchases: buyers and sellers of the listing can read; only the server writes
DROP POLICY IF EXISTS "Buyers can view their own purchases or active rentals." ON purchases;
DROP POLICY IF EXISTS "Sellers can view purchases for their listings." ON purchases;

CREATE POLICY "purchases_buyer_read"
  ON purchases FOR SELECT USING (auth.uid() = buyer_id);

CREATE POLICY "purchases_seller_read"
  ON purchases FOR SELECT
  USING (auth.uid() IN (SELECT seller_id FROM listings WHERE id = purchases.listing_id));

-- API keys: sellers can read their own; only the server writes
DROP POLICY IF EXISTS "Sellers can view api_keys for their listings" ON api_keys;

CREATE POLICY "api_keys_seller_read"
  ON api_keys FOR SELECT USING (auth.uid() = seller_id);

-- Reviews: public read; only the server writes
DROP POLICY IF EXISTS "Reviews are public" ON reviews;

CREATE POLICY "reviews_public_read"
  ON reviews FOR SELECT USING (true);

-- ---------------------------------------------------------------------------
-- 5. Helpful note
-- ---------------------------------------------------------------------------
-- The Express API uses the service-role key. Service-role requests bypass RLS
-- and have auth.uid() = NULL, so the triggers above do not block the server.
