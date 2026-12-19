const express = require('express');
const router = express.Router();
const { requireAuth, requireBuyer, requireSeller } = require('../middleware/authMiddleware');
const { supabaseAdmin } = require('../lib/supabaseAdmin');
const { createApiKey } = require('../lib/apiKey');
const { isEntitlementActive, getPurchasesForListing } = require('../lib/entitlements');

const IPFS_GATEWAY = (process.env.IPFS_GATEWAY || 'https://gateway.pinata.cloud/ipfs').replace(/\/+$/, '');

function ipfsUrl(value) {
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return value;
  return `${IPFS_GATEWAY}/${String(value).replace(/^ipfs:\/\//i, '')}`;
}

// GET /api/purchases/mine - buyer's purchases (safe fields only)
router.get('/mine', requireAuth, requireBuyer, async (req, res) => {
  try {
    const { data: purchases, error } = await supabaseAdmin
      .from('purchases')
      .select(`
        id, buyer_id, listing_id, type, price_paid, duration_days, expires_at,
        key_preview, is_active, tx_hash, payment_status, payment_method,
        amount_wei, platform_commission_wei, seller_payout_wei, created_at,
        listings(id, name, slug, category, type, description, short_description, model_card_url, architecture_notes, showcase_images),
        reviews(id, rating, body, created_at)
      `)
      .eq('buyer_id', req.user.id)
      .order('created_at', { ascending: false });

    if (error) throw error;

    const now = Date.now();
    const safePurchases = (purchases || []).map((purchase) => {
      const expired = purchase.type === 'rent' && purchase.expires_at
        ? new Date(purchase.expires_at).getTime() <= now
        : false;
      const canRun = purchase.type === 'buy'
        || (purchase.type === 'rent' && purchase.is_active !== false && !expired);

      // Never expose the hashed key. The raw key is shown once at checkout.
      const { api_key, ...rest } = purchase;

      // The model file CID is only for buyers who own the model, not renters.
      if (rest.type !== 'buy' && rest.listings) {
        rest.listings = { ...rest.listings, model_card_url: null };
      }

      return {
        ...rest,
        expired,
        can_run: canRun,
        is_entitled: purchase.type === 'buy' || canRun
      };
    });

    res.json(safePurchases);
  } catch (err) {
    console.error('Fetch purchases error:', err);
    res.status(500).json({ error: 'Failed to fetch purchases' });
  }
});

// GET /api/purchases/check/:listingId
router.get('/check/:listingId', requireAuth, requireBuyer, async (req, res) => {
  try {
    const purchases = await getPurchasesForListing(req.user.id, req.params.listingId);
    const active = purchases.find((purchase) => isEntitlementActive(purchase)) || null;

    res.json({
      alreadyPurchased: Boolean(active),
      hasOwned: purchases.some((purchase) => purchase.type === 'buy'),
      hasActiveRent: purchases.some((purchase) => purchase.type === 'rent' && isEntitlementActive(purchase)),
      type: active?.type || null,
      expiresAt: active?.expires_at || null
    });
  } catch (err) {
    console.error('Ownership check error:', err);
    res.status(500).json({ error: 'Failed to verify model ownership' });
  }
});

// GET /api/purchases/seller-stats
router.get('/seller-stats', requireAuth, requireSeller, async (req, res) => {
  try {
    const { data: listings, error: listingsError } = await supabaseAdmin
      .from('listings')
      .select('id, name')
      .eq('seller_id', req.user.id);

    if (listingsError) throw listingsError;

    const emptyChart = [];
    const today = new Date();
    for (let i = 29; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      emptyChart.push({ name: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), revenue: 0 });
    }

    if (!listings || listings.length === 0) {
      return res.json({ totalRevenue: 0, activeRentals: 0, recentTransactions: [], chartData: emptyChart });
    }

    const listingIds = listings.map((listing) => listing.id);

    const { data: purchases, error: purchasesError } = await supabaseAdmin
      .from('purchases')
      .select('*, listings(name), profiles!purchases_buyer_id_fkey(display_name)')
      .in('listing_id', listingIds)
      .order('created_at', { ascending: false });

    if (purchasesError) throw purchasesError;

    const totalRevenue = (purchases || []).reduce((sum, purchase) => sum + parseFloat(purchase.price_paid || 0), 0);
    const activeRentals = (purchases || []).filter((purchase) => purchase.type === 'rent' && isEntitlementActive(purchase)).length;

    const recentTransactions = (purchases || []).slice(0, 5).map((purchase) => ({
      id: purchase.id,
      model: purchase.listings?.name || 'Unknown',
      amount: parseFloat(purchase.price_paid || 0),
      type: purchase.type === 'rent' ? 'Rent' : 'Buy',
      date: new Date(purchase.created_at).toLocaleDateString(),
      buyer: purchase.profiles?.display_name || 'Anonymous'
    }));

    const chartDataMap = {};
    for (let i = 29; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      chartDataMap[d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })] = 0;
    }

    (purchases || []).forEach((purchase) => {
      const key = new Date(purchase.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      if (chartDataMap[key] !== undefined) {
        chartDataMap[key] += parseFloat(purchase.price_paid || 0);
      }
    });

    res.json({
      totalRevenue,
      activeRentals,
      recentTransactions,
      chartData: Object.entries(chartDataMap).map(([name, revenue]) => ({ name, revenue }))
    });
  } catch (err) {
    console.error('Seller stats error:', err);
    res.status(500).json({ error: 'Failed to fetch seller stats' });
  }
});

async function getOwnedPurchase(req, res) {
  const { data: purchase, error } = await supabaseAdmin
    .from('purchases')
    .select('*, listings(id, name, model_card_url, architecture_notes)')
    .eq('id', req.params.id)
    .eq('buyer_id', req.user.id)
    .single();

  if (error || !purchase) {
    res.status(404).json({ error: 'Purchase not found.' });
    return null;
  }
  return purchase;
}

// GET /api/purchases/:id/download - buyer-only model file access (purchases only)
router.get('/:id/download', requireAuth, requireBuyer, async (req, res) => {
  try {
    const purchase = await getOwnedPurchase(req, res);
    if (!purchase) return;

    if (purchase.type !== 'buy') {
      return res.status(403).json({ error: 'Downloads are only available for purchased (owned) models.' });
    }
    if (!purchase.listings?.model_card_url) {
      return res.status(404).json({ error: 'No model file is attached to this listing.' });
    }

    res.json({
      url: ipfsUrl(purchase.listings.model_card_url),
      filename: `${purchase.listings.name || 'model'}.gguf`
    });
  } catch (err) {
    console.error('Download error:', err);
    res.status(500).json({ error: 'Could not create a download link.' });
  }
});

// GET /api/purchases/:id/docs - instructions for owned models and active rentals
router.get('/:id/docs', requireAuth, requireBuyer, async (req, res) => {
  try {
    const purchase = await getOwnedPurchase(req, res);
    if (!purchase) return;

    if (!isEntitlementActive(purchase)) {
      return res.status(403).json({ error: 'This rental has expired.' });
    }
    if (!purchase.listings?.architecture_notes) {
      return res.status(404).json({ error: 'No documentation is attached to this listing.' });
    }

    res.json({ url: ipfsUrl(purchase.listings.architecture_notes) });
  } catch (err) {
    console.error('Docs error:', err);
    res.status(500).json({ error: 'Could not create a documentation link.' });
  }
});

// POST /api/purchases/:id/regenerate-key - rotate the API key for an active entitlement
router.post('/:id/regenerate-key', requireAuth, requireBuyer, async (req, res) => {
  try {
    const purchase = await getOwnedPurchase(req, res);
    if (!purchase) return;

    if (!isEntitlementActive(purchase)) {
      return res.status(403).json({ error: 'This rental has expired. Renew it to get a new key.' });
    }

    const apiKey = createApiKey('mm');
    const { error } = await supabaseAdmin
      .from('purchases')
      .update({ api_key: apiKey.hash, key_preview: apiKey.preview })
      .eq('id', purchase.id)
      .eq('buyer_id', req.user.id);

    if (error) throw error;

    res.json({ rawApiKey: apiKey.raw, keyPreview: apiKey.preview, message: 'API key regenerated. Save it now — it will not be shown again.' });
  } catch (err) {
    console.error('Regenerate key error:', err);
    res.status(500).json({ error: 'Could not regenerate the API key.' });
  }
});

// Legacy mock-payment endpoint intentionally removed.
router.post('/', (req, res) => {
  res.status(410).json({
    error: 'Mock purchases are disabled. Use the verified crypto checkout instead.',
    code: 'MOCK_PURCHASES_DISABLED'
  });
});

module.exports = router;
