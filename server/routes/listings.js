const express = require('express');
const router = express.Router();
const { requireAuth, requireSeller } = require('../middleware/authMiddleware');
const { supabaseAdmin } = require('../lib/supabaseAdmin');
const { filterSupportedListingFields } = require('../lib/schema');

const PUBLIC_LISTING_FIELDS = `
  id, seller_id, name, slug, category, type, description, short_description,
  capabilities, sample_input, sample_output, rent_price, buy_price,
  rent_enabled, buy_enabled, status, rating, total_reviews, total_sales,
  created_at, showcase_images, api_endpoint, profiles(display_name, avatar_url)
`;

const ALLOWED_CREATE_FIELDS = [
  'name', 'type', 'description', 'short_description', 'category',
  'capabilities', 'sample_input', 'sample_output',
  'rent_price', 'buy_price', 'rent_enabled', 'buy_enabled',
  'ownership_proof_url', 'model_card_url', 'architecture_notes', 'api_endpoint',
  'showcase_images',
  // Optional metadata columns (enabled after database/migrations/001...sql)
  'version', 'training_details', 'supported_framework', 'use_case'
];

const ALLOWED_UPDATE_FIELDS = [
  'name', 'description', 'short_description',
  'capabilities', 'sample_input', 'sample_output',
  'rent_price', 'buy_price', 'rent_enabled', 'buy_enabled',
  'ownership_proof_url', 'model_card_url', 'architecture_notes', 'api_endpoint',
  'status', 'showcase_images',
  'version', 'training_details', 'supported_framework', 'use_case'
];

function pickFields(obj, allowedFields) {
  const result = {};
  for (const key of allowedFields) {
    if (obj[key] !== undefined) result[key] = obj[key];
  }
  return result;
}

function cleanSearch(value) {
  return String(value || '').replace(/[%,()]/g, ' ').trim().slice(0, 80);
}

function asPrice(value, field) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > 10_000_000) {
    const error = new Error(`${field} must be a positive number.`);
    error.status = 400;
    throw error;
  }
  return number;
}

function validateListingPayload(fields, { creating = false } = {}) {
  if (creating) {
    if (!fields.name || String(fields.name).trim().length < 2) {
      const error = new Error('Name must be at least 2 characters.');
      error.status = 400;
      throw error;
    }
    if (!fields.type || !['model', 'agent'].includes(fields.type)) {
      const error = new Error('Type must be "model" or "agent".');
      error.status = 400;
      throw error;
    }
    if (!fields.category || String(fields.category).trim().length === 0) {
      const error = new Error('Category is required.');
      error.status = 400;
      throw error;
    }
  }

  if (fields.name !== undefined && String(fields.name).trim().length > 120) {
    const error = new Error('Name must be at most 120 characters.');
    error.status = 400;
    throw error;
  }
  if (fields.description !== undefined && String(fields.description).length > 20_000) {
    const error = new Error('Description is too long.');
    error.status = 400;
    throw error;
  }
  if (fields.rent_price !== undefined) fields.rent_price = asPrice(fields.rent_price, 'Rent price');
  if (fields.buy_price !== undefined) fields.buy_price = asPrice(fields.buy_price, 'Buy price');
  if (fields.rent_enabled !== undefined) fields.rent_enabled = Boolean(fields.rent_enabled);
  if (fields.buy_enabled !== undefined) fields.buy_enabled = Boolean(fields.buy_enabled);

  return fields;
}

// GET /api/listings - public, filterable, paginated
router.get('/', async (req, res) => {
  try {
    const { category, type, minPrice, maxPrice, search, limit, offset } = req.query;

    const pageSize = Math.min(Math.max(Number.parseInt(limit, 10) || 60, 1), 100);
    const start = Math.max(Number.parseInt(offset, 10) || 0, 0);

    let query = supabaseAdmin
      .from('listings')
      .select(PUBLIC_LISTING_FIELDS)
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .range(start, start + pageSize - 1);

    if (category && category !== 'All') query = query.eq('category', category);
    if (type && ['model', 'agent'].includes(type)) query = query.eq('type', type);

    if (minPrice !== undefined && minPrice !== '') {
      const min = Number(minPrice);
      if (Number.isFinite(min)) query = query.gte('rent_price', min);
    }
    if (maxPrice !== undefined && maxPrice !== '') {
      const max = Number(maxPrice);
      if (Number.isFinite(max)) query = query.lte('rent_price', max);
    }

    const term = cleanSearch(search);
    if (term) query = query.or(`name.ilike.%${term}%,description.ilike.%${term}%`);

    const { data: listings, error } = await query;
    if (error) throw error;

    res.json(listings || []);
  } catch (err) {
    console.error('List listings error:', err);
    res.status(500).json({ error: 'Failed to fetch listings' });
  }
});

// GET /api/listings/mine - seller's own listings (includes private fields)
router.get('/mine', requireAuth, requireSeller, async (req, res) => {
  try {
    const { data: listings, error } = await supabaseAdmin
      .from('listings')
      .select('*')
      .eq('seller_id', req.user.id)
      .order('created_at', { ascending: false });

    if (error) throw error;
    res.json(listings || []);
  } catch (err) {
    console.error('My listings error:', err);
    res.status(500).json({ error: 'Failed to fetch your listings' });
  }
});

// GET /api/listings/:slug - public detail (never exposes paid files)
router.get('/:slug', async (req, res) => {
  try {
    const { data: listing, error } = await supabaseAdmin
      .from('listings')
      .select(PUBLIC_LISTING_FIELDS)
      .eq('slug', req.params.slug)
      .eq('status', 'active')
      .single();

    if (error || !listing) return res.status(404).json({ error: 'Listing not found' });

    res.json(listing);
  } catch (err) {
    console.error('Listing detail error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/listings - create listing
router.post('/', requireAuth, requireSeller, async (req, res) => {
  try {
    const safeData = validateListingPayload(pickFields(req.body, ALLOWED_CREATE_FIELDS), { creating: true });

    // Only include optional columns that exist in the current database.
    const insertable = await filterSupportedListingFields(safeData);

    const baseSlug = safeData.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const listingData = {
      ...insertable,
      seller_id: req.user.id,
      slug: `${baseSlug || 'listing'}-${Date.now().toString().slice(-6)}`,
      status: 'pending',
      rating: 0,
      total_reviews: 0,
      total_sales: 0
    };

    const { data, error } = await supabaseAdmin
      .from('listings')
      .insert([listingData])
      .select()
      .single();

    if (error) throw error;
    res.status(201).json(data);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error('Create listing error:', err);
    res.status(500).json({ error: err.message || 'Failed to create listing' });
  }
});

// PATCH /api/listings/:id - update listing
router.patch('/:id', requireAuth, requireSeller, async (req, res) => {
  try {
    const { id } = req.params;

    const { data: existing, error: fetchError } = await supabaseAdmin
      .from('listings')
      .select('seller_id, status')
      .eq('id', id)
      .single();

    if (fetchError || !existing) return res.status(404).json({ error: 'Listing not found' });
    if (existing.seller_id !== req.user.id) return res.status(403).json({ error: 'Unauthorized' });

    const safeData = validateListingPayload(pickFields(req.body, ALLOWED_UPDATE_FIELDS));

    if (safeData.status && !['active', 'paused'].includes(safeData.status)) {
      return res.status(400).json({ error: 'Status can only be set to "active" or "paused".' });
    }

    // A seller must never be able to approve their own pending listing.
    if (existing.status === 'pending' && safeData.status === 'active') {
      return res.status(403).json({ error: 'This listing is awaiting admin approval.' });
    }
    if (existing.status === 'rejected' && safeData.status === 'active') {
      safeData.status = 'pending';
    }

    const updateable = await filterSupportedListingFields(safeData);

    // Pre-migration, a metadata-only edit can filter down to nothing. Fail with
    // an actionable message instead of Supabase coercing zero rows to one.
    if (Object.keys(updateable).length === 0) {
      return res.status(400).json({
        error: 'No supported fields to update. Run database/migrations/001_security_and_listing_metadata.sql to enable listing metadata columns.',
        code: 'NO_UPDATABLE_FIELDS'
      });
    }

    const { data, error } = await supabaseAdmin
      .from('listings')
      .update(updateable)
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;
    res.json(data);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error('Update listing error:', err);
    res.status(500).json({ error: 'Failed to update listing' });
  }
});

// DELETE /api/listings/:id - archive listing without destroying purchase history
router.delete('/:id', requireAuth, requireSeller, async (req, res) => {
  try {
    const { id } = req.params;

    const { data: existing, error: fetchError } = await supabaseAdmin
      .from('listings')
      .select('seller_id')
      .eq('id', id)
      .single();

    if (fetchError || !existing) return res.status(404).json({ error: 'Listing not found' });
    if (existing.seller_id !== req.user.id) return res.status(403).json({ error: 'Unauthorized' });

    const { error } = await supabaseAdmin
      .from('listings')
      .update({ status: 'paused', rent_enabled: false, buy_enabled: false })
      .eq('id', id);

    if (error) throw error;

    res.json({ message: 'Listing archived successfully. Existing purchase history is preserved.' });
  } catch (err) {
    console.error('Delete listing error:', err);
    res.status(500).json({ error: 'Failed to archive listing' });
  }
});

module.exports = router;
