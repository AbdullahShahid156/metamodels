const axios = require('axios');
const crypto = require('crypto');

const COMMISSION_RATE = { rent: 0.15, buy: 0.05 };
const WEI_PER_ETH = 10n ** 18n;
const MICRO = 1_000_000n;
const QUOTE_TTL_MS = Number.parseInt(process.env.QUOTE_TTL_MS || '900000', 10); // 15 minutes

let rateCache = { value: null, source: null, expiresAt: 0 };
const RATE_CACHE_MS = 5 * 60 * 1000;

function parseRate(value) {
  const rate = Number(value);
  return Number.isFinite(rate) && rate > 0 ? rate : null;
}

async function getEthUsdRate() {
  const configured = parseRate(process.env.ETH_USD_RATE);
  if (configured) return { value: configured, source: 'env' };

  if (rateCache.value && Date.now() < rateCache.expiresAt) {
    return { value: rateCache.value, source: rateCache.source };
  }

  try {
    const response = await axios.get(
      'https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd',
      { timeout: 6000 }
    );
    const live = parseRate(response?.data?.ethereum?.usd);
    if (live) {
      rateCache = { value: live, source: 'coingecko', expiresAt: Date.now() + RATE_CACHE_MS };
      return { value: live, source: 'coingecko' };
    }
  } catch (err) {
    console.warn('CoinGecko ETH rate unavailable:', err.message);
  }

  // Backup providers keep checkout working when CoinGecko is rate limited.
  const backups = [
    {
      source: 'coinbase',
      url: 'https://api.coinbase.com/v2/prices/ETH-USD/spot',
      pick: (data) => data?.data?.amount
    },
    {
      source: 'binance',
      url: 'https://api.binance.com/api/v3/ticker/price?symbol=ETHUSDT',
      pick: (data) => data?.price
    }
  ];

  for (const backup of backups) {
    try {
      const response = await axios.get(backup.url, { timeout: 6000 });
      const live = parseRate(backup.pick(response?.data));
      if (live) {
        rateCache = { value: live, source: backup.source, expiresAt: Date.now() + RATE_CACHE_MS };
        return { value: live, source: backup.source };
      }
    } catch (err) {
      console.warn(`${backup.source} ETH rate unavailable:`, err.message);
    }
  }

  const fallback = 3000;
  rateCache = { value: fallback, source: 'fallback', expiresAt: Date.now() + RATE_CACHE_MS };
  return { value: fallback, source: 'fallback' };
}

function toMicros(usd) {
  if (!Number.isFinite(usd) || usd < 0) throw new Error('Invalid USD amount');
  return BigInt(Math.round(usd * 1_000_000));
}

function usdToWei(usd, rate) {
  const usdMicros = toMicros(usd);
  const rateMicros = toMicros(rate);
  if (rateMicros <= 0n) throw new Error('Invalid ETH/USD rate');
  return (usdMicros * WEI_PER_ETH) / rateMicros;
}

function weiToEthString(wei) {
  const value = BigInt(wei);
  const whole = value / WEI_PER_ETH;
  const fraction = (value % WEI_PER_ETH).toString().padStart(18, '0').replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : `${whole}`;
}

function normalizeDuration(type, durationDays) {
  if (type !== 'rent') return null;
  const parsed = Number.parseInt(durationDays, 10);
  if (!Number.isFinite(parsed) || parsed < 1 || parsed > 365) {
    const error = new Error('Rental duration must be between 1 and 365 days.');
    error.status = 400;
    throw error;
  }
  return parsed;
}

/**
 * Server-side pricing. Never trust an amount supplied by the browser.
 */
async function buildQuote({ listing, type, durationDays }) {
  if (!listing) {
    const error = new Error('Listing not found');
    error.status = 404;
    throw error;
  }
  if (!['rent', 'buy'].includes(type)) {
    const error = new Error('Type must be "rent" or "buy".');
    error.status = 400;
    throw error;
  }
  if (listing.status !== 'active') {
    const error = new Error('This listing is not available for purchase.');
    error.status = 409;
    throw error;
  }

  const days = normalizeDuration(type, durationDays);
  const price = type === 'rent' ? Number(listing.rent_price) : Number(listing.buy_price);
  if (!Number.isFinite(price) || price <= 0) {
    const error = new Error(type === 'rent' ? 'Rental is not available for this listing.' : 'Buying is not available for this listing.');
    error.status = 409;
    throw error;
  }
  if (type === 'rent' && listing.rent_enabled === false) {
    const error = new Error('Rental is disabled for this listing.');
    error.status = 409;
    throw error;
  }
  if (type === 'buy' && listing.buy_enabled === false) {
    const error = new Error('Buying is disabled for this listing.');
    error.status = 409;
    throw error;
  }

  const baseUsd = type === 'rent' ? price * days : price;
  const commissionRate = COMMISSION_RATE[type];
  const feeUsd = baseUsd * commissionRate;
  const totalUsd = baseUsd + feeUsd;

  const rate = await getEthUsdRate();
  const baseWei = usdToWei(baseUsd, rate.value);
  const feeWei = usdToWei(feeUsd, rate.value);
  const amountWei = baseWei + feeWei; // amount = base + fee, so payout = amount - fee
  const sellerPayoutWei = amountWei - feeWei;

  return {
    listingId: listing.id,
    type,
    durationDays: days,
    baseUsd: Number(baseUsd.toFixed(2)),
    feeUsd: Number(feeUsd.toFixed(2)),
    totalUsd: Number(totalUsd.toFixed(2)),
    commissionRate,
    ethUsd: rate.value,
    ethUsdSource: rate.source,
    amountWei: amountWei.toString(),
    amountEth: weiToEthString(amountWei),
    baseWei: baseWei.toString(),
    platformCommissionWei: feeWei.toString(),
    sellerPayoutWei: sellerPayoutWei.toString()
  };
}

/**
 * Canonical message signed by the buyer's wallet. The transaction hash is
 * included so a signature cannot be replayed for a different purchase.
 */
function purchaseMessageTemplate({ listingId, type, durationDays, amountWei }) {
  return [
    'MetaModels purchase authorization',
    `Listing: ${listingId}`,
    `Type: ${type}`,
    `Duration days: ${type === 'rent' ? durationDays : 0}`,
    `Amount wei: ${amountWei}`,
    'Transaction: {{TX_HASH}}'
  ].join('\n');
}

function purchaseMessage({ listingId, type, durationDays, amountWei, txHash }) {
  return purchaseMessageTemplate({ listingId, type, durationDays, amountWei })
    .replace('{{TX_HASH}}', String(txHash).toLowerCase());
}

/**
 * A quote must be tamper-proof: the browser pays exactly the amount that was
 * quoted, even if the ETH/USD rate changes while the wallet confirmation is
 * open. The token is an HMAC-signed snapshot of the server-computed quote.
 */
function getQuoteSecret() {
  const secret = process.env.QUOTE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) {
    const error = new Error('Quote signing is not configured.');
    error.status = 500;
    throw error;
  }
  return secret;
}

function signQuote(quote) {
  const payload = {
    listingId: quote.listingId,
    type: quote.type,
    durationDays: quote.durationDays,
    baseUsd: quote.baseUsd,
    feeUsd: quote.feeUsd,
    totalUsd: quote.totalUsd,
    commissionRate: quote.commissionRate,
    ethUsd: quote.ethUsd,
    amountWei: quote.amountWei,
    amountEth: quote.amountEth,
    baseWei: quote.baseWei,
    platformCommissionWei: quote.platformCommissionWei,
    sellerPayoutWei: quote.sellerPayoutWei,
    exp: Date.now() + QUOTE_TTL_MS
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto.createHmac('sha256', getQuoteSecret()).update(body).digest('base64url');
  return `${body}.${signature}`;
}

function verifyQuoteToken(token) {
  if (typeof token !== 'string' || !token.includes('.')) {
    const error = new Error('A valid payment quote is required.');
    error.status = 400;
    error.code = 'QUOTE_REQUIRED';
    throw error;
  }
  const [body, signature] = token.split('.');
  const expected = crypto.createHmac('sha256', getQuoteSecret()).update(body).digest('base64url');
  const sigBuffer = Buffer.from(signature || '', 'utf8');
  const expectedBuffer = Buffer.from(expected, 'utf8');
  if (sigBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(sigBuffer, expectedBuffer)) {
    const error = new Error('The payment quote is invalid.');
    error.status = 400;
    error.code = 'INVALID_QUOTE';
    throw error;
  }

  let payload;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    const error = new Error('The payment quote is invalid.');
    error.status = 400;
    error.code = 'INVALID_QUOTE';
    throw error;
  }

  if (!payload.exp || Date.now() > payload.exp) {
    const error = new Error('The payment quote has expired. Refresh the page and try again.');
    error.status = 400;
    error.code = 'QUOTE_EXPIRED';
    throw error;
  }
  return payload;
}

module.exports = {
  COMMISSION_RATE,
  buildQuote,
  getEthUsdRate,
  purchaseMessage,
  purchaseMessageTemplate,
  signQuote,
  verifyQuoteToken,
  weiToEthString
};
