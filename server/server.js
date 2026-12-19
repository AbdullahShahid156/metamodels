require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit').rateLimit;

const app = express();
const PORT = Number.parseInt(process.env.PORT || '5000', 10);

// ---------------------------------------------------------------------------
// Security & parsing middleware
// ---------------------------------------------------------------------------
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(helmet({
  crossOriginResourcePolicy: false,
  contentSecurityPolicy: false // the API serves JSON only
}));

const defaultOrigins = ['http://localhost:5173', 'http://127.0.0.1:5173'];
const configuredOrigins = (process.env.CORS_ORIGINS || process.env.CLIENT_URL || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
const allowedOrigins = configuredOrigins.length ? configuredOrigins : defaultOrigins;

app.use(cors({
  origin(origin, callback) {
    if (!origin) return callback(null, true); // curl / server-to-server
    if (allowedOrigins.includes(origin)) return callback(null, true);
    if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return callback(null, true);
    return callback(new Error('Origin is not allowed by CORS'));
  },
  credentials: true
}));

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down.' }
});
const authLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Try again in a minute.' }
});
const inferenceLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many model runs. Wait a moment and try again.' }
});

app.use('/api', apiLimiter);
app.use('/api/auth', authLimiter);
app.use('/api/crypto', authLimiter);
app.use('/api/inference/run', inferenceLimiter);

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------
app.use('/api/listings', require('./routes/listings'));
app.use('/api/purchases', require('./routes/purchases'));
app.use('/api/crypto', require('./routes/crypto'));
app.use('/api/inference', require('./routes/inference'));
app.use('/api/apikeys', require('./routes/apikeys'));
app.use('/api/users', require('./routes/users'));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/ipfs', require('./routes/ipfs'));
app.use('/api/reviews', require('./routes/reviews'));
app.use('/api/admin', require('./routes/admin'));

app.get('/api/health', async (req, res) => {
  let ollama = false;
  try {
    const { isOllamaOnline } = require('./lib/ollama');
    const status = await isOllamaOnline();
    ollama = status.online;
  } catch {
    ollama = false;
  }

  res.json({
    status: 'ok',
    time: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    ollama
  });
});

// JSON 404 for unknown API routes
app.use('/api', (req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
});

// Global error handler (never leak stack traces to clients)
app.use((err, req, res, next) => {
  console.error('Unhandled API error:', err);

  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'Uploaded file is too large.' });
  }
  if (err.message === 'Origin is not allowed by CORS') {
    return res.status(403).json({ error: 'Origin is not allowed.' });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON body.' });
  }

  res.status(err.status || 500).json({
    error: process.env.NODE_ENV === 'production'
      ? 'Internal server error'
      : (err.message || 'Internal server error')
  });
});

// ---------------------------------------------------------------------------
// Background cleanup
// ---------------------------------------------------------------------------
const { supabaseAdmin } = require('./lib/supabaseAdmin');
const cleanupTimer = setInterval(async () => {
  try {
    const now = new Date().toISOString();
    await supabaseAdmin
      .from('purchases')
      .update({ is_active: false })
      .eq('is_active', true)
      .lt('expires_at', now);
  } catch (err) {
    console.error('Expiration cleanup error:', err.message);
  }
}, 1000 * 60 * 60);
if (cleanupTimer.unref) cleanupTimer.unref();

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
if (require.main === module) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`✅ MetaModels API running on http://localhost:${PORT}`);
    console.log(`   CORS origins: ${allowedOrigins.join(', ')}`);
  });
}

module.exports = app;
