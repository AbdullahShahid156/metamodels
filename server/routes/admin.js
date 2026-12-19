const express = require('express');
const router = express.Router();
const { requireAuth, requireAdmin } = require('../middleware/authMiddleware');
const { supabaseAdmin } = require('../lib/supabaseAdmin');

// GET /api/admin/stats
router.get('/stats', requireAuth, requireAdmin, async (req, res) => {
  try {
    // Total revenue
    const { data: purchases, error: pError } = await supabaseAdmin
      .from('purchases')
      .select('price_paid, platform_commission_wei, amount_wei');
    
    if (pError) throw pError;
    
    const totalGrossRevenue = purchases.reduce((sum, p) => sum + parseFloat(p.price_paid || 0), 0);
    const platformEarningsWei = purchases.reduce((sum, p) => sum + BigInt(Math.round(parseFloat(p.platform_commission_wei || 0))), 0n);
    const platformEarnings = Number(platformEarningsWei) / 1e18;

    const { count: activeListingsCount, error: lError } = await supabaseAdmin
      .from('listings')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'active');
      
    if (lError) throw lError;

    const { count: pendingCount, error: pendingError } = await supabaseAdmin
      .from('listings')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'pending');

    if (pendingError) throw pendingError;

    const { count: usersCount, error: uError } = await supabaseAdmin
      .from('profiles')
      .select('*', { count: 'exact', head: true });
      
    if (uError) throw uError;

    res.json({
      totalRevenue: totalGrossRevenue,
      platformEarnings,
      platformEarningsEth: platformEarnings,
      platformEarningsWei: platformEarningsWei.toString(),
      activeListingsCount,
      pendingListingsCount: pendingCount,
      usersCount
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch admin stats' });
  }
});

// GET /api/admin/pending-listings
router.get('/pending-listings', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('listings')
      .select('*, profiles(display_name, avatar_url)')
      .eq('status', 'pending')
      .order('created_at', { ascending: false });

    if (error) throw error;
    res.json(data);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch pending listings' });
  }
});

// PATCH /api/admin/listings/:id/approve
router.patch('/listings/:id/approve', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { error } = await supabaseAdmin
      .from('listings')
      .update({ status: 'active' })
      .eq('id', id);

    if (error) throw error;
    res.json({ message: 'Listing approved successfully' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to approve listing' });
  }
});

// PATCH /api/admin/listings/:id/reject
router.patch('/listings/:id/reject', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { error } = await supabaseAdmin
      .from('listings')
      .update({ status: 'rejected' })
      .eq('id', id);

    if (error) throw error;
    res.json({ message: 'Listing rejected successfully' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to reject listing' });
  }
});

// GET /api/admin/crypto-payments
router.get('/crypto-payments', requireAuth, requireAdmin, async (req, res) => {
    try {
        const { data, error } = await supabaseAdmin
            .from('purchases')
            .select('id, buyer_id, listing_id, type, price_paid, duration_days, expires_at, key_preview, is_active, tx_hash, payment_status, payment_method, amount_wei, platform_commission_wei, seller_payout_wei, created_at, listings(name), profiles!inner(display_name)')
            .eq('payment_method', 'crypto')
            .order('created_at', { ascending: false });

        if (error) throw error;
        res.json(data);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to fetch crypto payments' });
    }
});

// GET /api/admin/sellers
router.get('/sellers', requireAuth, requireAdmin, async (req, res) => {
    try {
        // 1. Fetch all sellers
        const { data: sellers, error: sellersError } = await supabaseAdmin
            .from('profiles')
            .select('id, display_name, avatar_url')
            .in('role', ['seller', 'both']);
        
        if (sellersError) throw sellersError;

        const sellerIds = sellers.map(s => s.id);
        if (sellerIds.length === 0) return res.json([]);

        const { data: listings, error: listingsError } = await supabaseAdmin
            .from('listings')
            .select('id, name, status, rent_price, buy_price, total_sales, seller_id')
            .in('seller_id', sellerIds);

        if (listingsError) throw listingsError;

        // 2. Fetch ALL purchases (commission fields are required for accurate reporting)
        const { data: allPurchases, error: purchasesError } = await supabaseAdmin
            .from('purchases')
            .select('price_paid, platform_commission_wei, seller_payout_wei, listing_id, listings(seller_id)');

        if (purchasesError) throw purchasesError;

        // 3. Map stats based on purchases (The Source of Truth)
        const sellersWithStats = sellers.map(seller => {
            const sellerListings = (listings || []).filter(l => l.seller_id === seller.id);
            const sellerPurchases = (allPurchases || []).filter(p => p.listings?.seller_id === seller.id);

            const totalRevenue = sellerPurchases.reduce((acc, p) => acc + parseFloat(p.price_paid || 0), 0);
            const totalCommissionWei = sellerPurchases.reduce(
                (acc, p) => acc + BigInt(Math.round(parseFloat(p.platform_commission_wei || 0))),
                0n
            );
            const totalPayoutWei = sellerPurchases.reduce(
                (acc, p) => acc + BigInt(Math.round(parseFloat(p.seller_payout_wei || 0))),
                0n
            );

            return {
                ...seller,
                totalRevenue,
                totalCommission: Number(totalCommissionWei) / 1e18,
                totalPayoutEth: Number(totalPayoutWei) / 1e18,
                totalSales: sellerPurchases.length,
                listingCount: sellerListings.length || 0,
                activeListings: sellerListings.filter(l => l.status === 'active') || []
            };
        });

        res.json(sellersWithStats);
    } catch (err) {
        console.error('Seller Insights Error:', err);
        res.status(500).json({ error: 'Failed to fetch sellers data' });
    }
});

module.exports = router;
