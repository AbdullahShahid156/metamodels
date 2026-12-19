const { supabaseAdmin } = require('../lib/supabaseAdmin');

/**
 * Verifies a Supabase access token and attaches the user + profile.
 * Uses the service-role client to fetch the profile so RLS cannot hide it.
 */
const requireAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Missing or malformed Authorization header' });
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      return res.status(401).json({ error: 'Missing access token' });
    }

    const { data: { user }, error } = await supabaseAdmin.auth.getUser(token);
    if (error || !user) {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }

    req.user = user;

    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single();
    req.profile = profile || null;

    next();
  } catch (err) {
    console.error('Auth middleware error:', err);
    res.status(500).json({ error: 'Internal server error during auth' });
  }
};

/**
 * Optional authentication: attaches the user when a valid token is present,
 * but never rejects anonymous requests.
 */
const optionalAuth = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return next();
  return requireAuth(req, res, next);
};

const requireSeller = (req, res, next) => {
  if (!req.profile || (req.profile.role !== 'seller' && req.profile.role !== 'both')) {
    return res.status(403).json({ error: 'Forbidden: Requires seller role' });
  }
  next();
};

const requireBuyer = (req, res, next) => {
  if (!req.profile || (req.profile.role !== 'buyer' && req.profile.role !== 'both')) {
    return res.status(403).json({ error: 'Forbidden: Requires buyer role' });
  }
  next();
};

const requireAdmin = (req, res, next) => {
  if (!req.profile || req.profile.is_admin !== true) {
    return res.status(403).json({ error: 'Forbidden: Requires admin privileges' });
  }
  next();
};

module.exports = { requireAuth, optionalAuth, requireSeller, requireBuyer, requireAdmin };
