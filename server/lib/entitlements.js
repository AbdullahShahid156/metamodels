const { supabaseAdmin } = require('./supabaseAdmin');

function isEntitlementActive(purchase, now = Date.now()) {
  if (!purchase) return false;
  if (purchase.type === 'buy') return true;
  if (purchase.type !== 'rent') return false;
  if (purchase.is_active === false) return false;
  if (!purchase.expires_at) return true;
  return new Date(purchase.expires_at).getTime() > now;
}

async function getPurchasesForListing(buyerId, listingId) {
  const { data, error } = await supabaseAdmin
    .from('purchases')
    .select('*')
    .eq('buyer_id', buyerId)
    .eq('listing_id', listingId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data || [];
}

async function getActivePurchase(buyerId, listingId) {
  const purchases = await getPurchasesForListing(buyerId, listingId);
  const now = Date.now();
  return purchases.find((purchase) => isEntitlementActive(purchase, now)) || null;
}

async function hasActiveEntitlement(buyerId, listingId) {
  return Boolean(await getActivePurchase(buyerId, listingId));
}

async function getPurchaseByApiKey(rawApiKey) {
  const { hashApiKey } = require('./apiKey');
  const { data, error } = await supabaseAdmin
    .from('purchases')
    .select('*')
    .eq('api_key', hashApiKey(rawApiKey))
    .order('created_at', { ascending: false })
    .limit(5);

  if (error) throw error;
  const now = Date.now();
  return (data || []).find((purchase) => isEntitlementActive(purchase, now)) || null;
}

module.exports = {
  isEntitlementActive,
  getPurchasesForListing,
  getActivePurchase,
  hasActiveEntitlement,
  getPurchaseByApiKey
};
