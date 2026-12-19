const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/authMiddleware');
const { supabaseAdmin } = require('../lib/supabaseAdmin');
const { getPurchaseByApiKey, getActivePurchase } = require('../lib/entitlements');
const { ensureModelForListing, chat, isOllamaOnline, modelNameForListing, hasOllamaModel } = require('../lib/ollama');

const MAX_MESSAGES = 24;
const MAX_MESSAGE_CHARS = 6000;
const MAX_TOTAL_CHARS = 24000;

function apiError(status, message, code) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

/**
 * Accepts either a Supabase Bearer token (website) or an x-api-key header
 * (server-to-server integrations). Both paths resolve to a buyer user.
 */
async function authenticateAny(req, res, next) {
  const apiKey = req.headers['x-api-key'];
  if (apiKey) {
    try {
      const purchase = await getPurchaseByApiKey(apiKey);
      if (!purchase) {
        return res.status(401).json({ error: 'Invalid, expired, or revoked API key.', code: 'INVALID_API_KEY' });
      }
      req.apiKeyPurchase = purchase;
      req.user = { id: purchase.buyer_id };
      req.profile = { role: 'buyer' };
      return next();
    } catch (err) {
      console.error('API key authentication error:', err);
      return res.status(500).json({ error: 'Could not validate API key.' });
    }
  }
  return requireAuth(req, res, next);
}

function normalizeMessages(body) {
  let messages = body.messages;

  if (!messages && typeof body.prompt === 'string') {
    messages = [{ role: 'user', content: body.prompt }];
  }

  if (!Array.isArray(messages) || messages.length === 0) {
    throw apiError(400, 'A prompt or a non-empty messages array is required.', 'INVALID_PROMPT');
  }
  if (messages.length > MAX_MESSAGES) {
    throw apiError(400, `A conversation can contain at most ${MAX_MESSAGES} messages.`, 'INVALID_PROMPT');
  }

  let total = 0;
  const normalized = messages.map((message) => {
    const role = message?.role;
    const content = typeof message?.content === 'string' ? message.content.trim() : '';
    if (!['system', 'user', 'assistant'].includes(role)) {
      throw apiError(400, 'Message roles must be system, user, or assistant.', 'INVALID_PROMPT');
    }
    if (!content) throw apiError(400, 'Messages cannot be empty.', 'INVALID_PROMPT');
    if (content.length > MAX_MESSAGE_CHARS) {
      throw apiError(400, `Each message must be at most ${MAX_MESSAGE_CHARS} characters.`, 'INVALID_PROMPT');
    }
    total += content.length;
    return { role, content };
  });

  if (total > MAX_TOTAL_CHARS) {
    throw apiError(400, `The conversation is too long (max ${MAX_TOTAL_CHARS} characters).`, 'INVALID_PROMPT');
  }

  return normalized;
}

// GET /api/inference/health - diagnostics for the website / admins
router.get('/health', async (req, res) => {
  const status = await isOllamaOnline();
  res.json({
    ollama: status.online,
    modelCount: status.models.length,
    models: status.models.map((model) => model.name),
    error: status.online ? null : status.error
  });
});

// GET /api/inference/status?listing_id=... - is this listing runnable right now?
router.get('/status', authenticateAny, async (req, res) => {
  try {
    const listingId = req.query.listing_id;
    if (!listingId) return res.status(400).json({ error: 'listing_id is required.' });

    const { data: listing } = await supabaseAdmin
      .from('listings')
      .select('id, name, status, seller_id, model_card_url')
      .eq('id', listingId)
      .single();
    if (!listing) return res.status(404).json({ error: 'Listing not found.' });

    const ollama = await isOllamaOnline();
    const modelName = modelNameForListing(listing.id);
    const registered = ollama.online ? await hasOllamaModel(modelName) : false;

    res.json({
      ollama: ollama.online,
      hasIpfsModel: Boolean(listing.model_card_url),
      modelName,
      registered,
      ready: ollama.online && Boolean(listing.model_card_url),
      message: ollama.online
        ? (registered ? 'Model is ready to run.' : 'The model will be downloaded and registered on first use.')
        : 'Ollama is not running. Start Ollama to use the playground.'
    });
  } catch (err) {
    console.error('Inference status error:', err);
    res.status(500).json({ error: 'Could not check inference status.' });
  }
});

// POST /api/inference/run
router.post('/run', authenticateAny, async (req, res) => {
  try {
    const { listing_id, slug } = req.body;

    if (!listing_id && !slug) {
      return res.status(400).json({ error: 'listing_id is required.' });
    }

    let listingQuery = supabaseAdmin
      .from('listings')
      .select('id, name, slug, status, seller_id, model_card_url, architecture_notes');
    listingQuery = listing_id ? listingQuery.eq('id', listing_id) : listingQuery.eq('slug', slug);

    const { data: listing, error: listingError } = await listingQuery.single();
    if (listingError || !listing) {
      return res.status(404).json({ error: 'Listing not found.' });
    }

    // If the request came from an API key, it must match the requested listing.
    if (req.apiKeyPurchase && req.apiKeyPurchase.listing_id !== listing.id) {
      return res.status(403).json({ error: 'This API key is not valid for that listing.', code: 'INVALID_API_KEY' });
    }

    let entitlement = req.apiKeyPurchase;
    let isSellerOrAdmin = false;

    if (!entitlement) {
      entitlement = await getActivePurchase(req.user.id, listing.id);
      isSellerOrAdmin = req.profile?.is_admin === true || listing.seller_id === req.user.id;
    }

    if (!entitlement && !isSellerOrAdmin) {
      return res.status(403).json({
        error: 'Rent or buy this model before running it.',
        code: 'NO_ENTITLEMENT'
      });
    }

    if (listing.status !== 'active' && !isSellerOrAdmin) {
      return res.status(403).json({ error: 'This listing is not active.', code: 'LISTING_INACTIVE' });
    }

    const messages = normalizeMessages(req.body);
    const modelName = await ensureModelForListing(listing);
    const result = await chat({ model: modelName, messages });

    res.json({
      response: result.response,
      model: result.model,
      listing_id: listing.id,
      listing_name: listing.name,
      eval_count: result.evalCount,
      total_ms: result.totalMs,
      via: req.apiKeyPurchase ? 'api_key' : (isSellerOrAdmin ? 'seller_preview' : 'session')
    });
  } catch (err) {
    console.error('Inference error:', err.message);

    if (err.code === 'OLLAMA_OFFLINE') {
      return res.status(503).json({ error: err.message, code: err.code });
    }
    if (['MODEL_NOT_RUNNABLE', 'MODEL_TOO_LARGE'].includes(err.code)) {
      return res.status(422).json({ error: err.message, code: err.code });
    }
    if (err.code === 'MODEL_DOWNLOAD_FAILED' || err.code === 'OLLAMA_CREATE_FAILED') {
      return res.status(502).json({ error: err.message, code: err.code });
    }
    if (err.status) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }

    res.status(500).json({
      error: 'The model could not be run. Make sure Ollama is installed and running on the server.',
      code: 'INFERENCE_FAILED'
    });
  }
});

module.exports = router;
