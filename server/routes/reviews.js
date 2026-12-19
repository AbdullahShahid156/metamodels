const express = require('express');
const router = express.Router();
const { requireAuth, requireBuyer } = require('../middleware/authMiddleware');
const { supabaseAdmin } = require('../lib/supabaseAdmin');

// POST /api/reviews - submit a review for a purchase
router.post('/', requireAuth, requireBuyer, async (req, res) => {
  try {
    const { purchase_id, listing_id, rating, body } = req.body;

    if (!purchase_id || !listing_id || !rating) {
      return res.status(400).json({ error: 'purchase_id, listing_id, and rating are required.' });
    }
    if (!Number.isInteger(Number(rating)) || Number(rating) < 1 || Number(rating) > 5) {
      return res.status(400).json({ error: 'Rating must be between 1 and 5.' });
    }
    if (body && String(body).length > 2000) {
      return res.status(400).json({ error: 'Review text must be at most 2000 characters.' });
    }

    // Verify the purchase belongs to this user
    const { data: purchase, error: purchaseError } = await supabaseAdmin
      .from('purchases')
      .select('*')
      .eq('id', purchase_id)
      .eq('buyer_id', req.user.id)
      .single();

    if (purchaseError || !purchase) {
      return res.status(404).json({ error: 'Purchase not found or not yours.' });
    }

    // A review must be attached to the listing that was actually purchased.
    if (purchase.listing_id !== listing_id) {
      return res.status(400).json({ error: 'This purchase does not belong to that listing.' });
    }

    // Check if a review already exists for this purchase
    const { data: existingReview } = await supabaseAdmin
      .from('reviews')
      .select('id')
      .eq('purchase_id', purchase_id)
      .maybeSingle();

    if (existingReview) {
      return res.status(409).json({ error: 'You have already reviewed this purchase.' });
    }

    // Create review
    const { data: review, error: reviewError } = await supabaseAdmin
      .from('reviews')
      .insert([{
        buyer_id: req.user.id,
        listing_id,
        purchase_id,
        rating: Number(rating),
        body: body ? String(body).trim() : null
      }])
      .select()
      .single();

    if (reviewError) throw reviewError;

    // Recalculate listing rating
    const { data: allReviews } = await supabaseAdmin
      .from('reviews')
      .select('rating')
      .eq('listing_id', listing_id);

    const reviews = allReviews || [];
    const avgRating = reviews.length
      ? reviews.reduce((sum, item) => sum + item.rating, 0) / reviews.length
      : 0;

    await supabaseAdmin
      .from('listings')
      .update({
        rating: parseFloat(avgRating.toFixed(1)),
        total_reviews: reviews.length
      })
      .eq('id', listing_id);

    res.status(201).json(review);
  } catch (err) {
    console.error('Review submit error:', err);
    res.status(500).json({ error: err.message || 'Failed to submit review' });
  }
});

// GET /api/reviews/:listing_id - get reviews for a listing
router.get('/:listing_id', async (req, res) => {
  try {
    const { data: reviews, error } = await supabaseAdmin
      .from('reviews')
      .select('*, profiles(display_name, avatar_url)')
      .eq('listing_id', req.params.listing_id)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) throw error;
    res.json(reviews || []);
  } catch (err) {
    console.error('Fetch reviews error:', err);
    res.status(500).json({ error: 'Failed to fetch reviews' });
  }
});

module.exports = router;
