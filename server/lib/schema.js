const { supabaseAdmin } = require('./supabaseAdmin');

/**
 * Supabase is not able to run DDL through the JS client, so optional columns
 * (added by database/migrations/*.sql) are detected once at runtime.
 * This keeps the API working before and after the migration is applied.
 */
let cache = { columns: null, expiresAt: 0 };
const CACHE_MS = 60 * 1000;

async function getListingColumns() {
  if (cache.columns && Date.now() < cache.expiresAt) return cache.columns;

  const { data, error } = await supabaseAdmin.from('listings').select('*').limit(1);
  if (error) {
    console.warn('Could not inspect listings schema:', error.message);
    cache = { columns: new Set(), expiresAt: Date.now() + CACHE_MS };
    return cache.columns;
  }

  const columns = new Set(data && data[0] ? Object.keys(data[0]) : []);
  cache = { columns, expiresAt: Date.now() + CACHE_MS };
  return columns;
}

async function hasListingColumn(column) {
  const columns = await getListingColumns();
  return columns.has(column);
}

/**
 * Drops optional listing fields that do not exist in the current database yet.
 * Required fields are always kept.
 */
async function filterSupportedListingFields(fields) {
  const columns = await getListingColumns();
  const result = {};
  for (const [key, value] of Object.entries(fields)) {
    if (columns.has(key)) result[key] = value;
  }
  return result;
}

async function getListingColumnsSnapshot() {
  const columns = await getListingColumns();
  return [...columns];
}

module.exports = {
  getListingColumns,
  hasListingColumn,
  filterSupportedListingFields,
  getListingColumnsSnapshot
};
