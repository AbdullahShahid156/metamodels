const express = require('express');
const router = express.Router();
const { requireAuth, requireSeller } = require('../middleware/authMiddleware');
const { supabaseAdmin } = require('../lib/supabaseAdmin');
const { createApiKey } = require('../lib/apiKey');

// GET /api/apikeys/:listingId - seller views keys for a listing
router.get('/:listingId', requireAuth, requireSeller, async (req, res) => {
  try {
    const { listingId } = req.params;
    
    // Check ownership
    const { data: listing, error: listingError } = await supabaseAdmin
      .from('listings')
      .select('seller_id')
      .eq('id', listingId)
      .single();

    if (listingError || listing.seller_id !== req.user.id) {
      return res.status(403).json({ error: 'Not authorized for this listing' });
    }

    const { data: keys, error: keysError } = await supabaseAdmin
      .from('api_keys')
      .select('id, listing_id, key_preview, expiry_date, usage_limit, usage_count, is_active, created_at')
      .eq('listing_id', listingId)
      .order('created_at', { ascending: false });

    if (keysError) throw keysError;
    res.json(keys || []);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch API keys' });
  }
});

// POST /api/apikeys/generate - seller generates specialized key
router.post('/generate', requireAuth, requireSeller, async (req, res) => {
  try {
    const { listing_id, expiry_days, usage_limit } = req.body;

    const { data: listing } = await supabaseAdmin
      .from('listings')
      .select('seller_id')
      .eq('id', listing_id)
      .single();

    if (!listing || listing.seller_id !== req.user.id) {
      return res.status(403).json({ error: 'Not authorized' });
    }

    const apiKey = createApiKey('nm_sel');
    
    const keyData = {
      seller_id: req.user.id,
      listing_id,
      key_hash: apiKey.hash,
      key_preview: apiKey.preview,
      expiry_date: expiry_days ? new Date(Date.now() + expiry_days * 24 * 60 * 60 * 1000).toISOString() : null,
      usage_limit: usage_limit || null,
      is_active: true
    };

    const { data: storedKey, error } = await supabaseAdmin
      .from('api_keys')
      .insert([keyData])
      .select('id, listing_id, key_preview, expiry_date, usage_limit, usage_count, is_active, created_at')
      .single();

    if (error) throw error;
    res.status(201).json({ apiKey: storedKey, rawApiKey: apiKey.raw });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to generate API key' });
  }
});

// DELETE /api/apikeys/:id - revoke key
router.delete('/:id', requireAuth, requireSeller, async (req, res) => {
    try {
        const { id } = req.params;
        const { error } = await supabaseAdmin
            .from('api_keys')
            .update({ is_active: false })
            .match({ id: id, seller_id: req.user.id });
        
        if (error) throw error;
        res.json({ success: true });
    } catch(err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to revoke key' });
    }
});

module.exports = router;
