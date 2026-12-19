const crypto = require('crypto');

/**
 * Creates a new API key.
 * The raw key is returned exactly once so it can be shown to the buyer.
 * Only the SHA-256 hash should ever be stored in the database.
 */
function createApiKey(prefix = 'mm') {
  const raw = `${prefix}_${crypto.randomBytes(24).toString('hex')}`;
  return {
    raw,
    hash: hashApiKey(raw),
    preview: `${raw.slice(0, 11)}...`
  };
}

function hashApiKey(raw) {
  return crypto.createHash('sha256').update(String(raw)).digest('hex');
}

module.exports = { createApiKey, hashApiKey };
