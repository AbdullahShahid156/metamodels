const express = require('express');
const router = express.Router();
const { requireAuth, requireBuyer } = require('../middleware/authMiddleware');
const { supabaseAdmin } = require('../lib/supabaseAdmin');
const { ethers } = require('ethers');
const { createApiKey } = require('../lib/apiKey');
const { getPurchasesForListing, isEntitlementActive } = require('../lib/entitlements');
const { buildQuote, purchaseMessage, purchaseMessageTemplate, signQuote, verifyQuoteToken } = require('../lib/pricing');

const CHAIN_ID = Number.parseInt(process.env.CHAIN_ID || '11155111', 10); // Sepolia
const TX_HASH_REGEX = /^0x[a-fA-F0-9]{64}$/;

function httpError(status, message, code) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

async function getListing(listingId) {
  const { data: listing, error } = await supabaseAdmin
    .from('listings')
    .select('*')
    .eq('id', listingId)
    .single();
  if (error || !listing) throw httpError(404, 'Listing not found', 'LISTING_NOT_FOUND');
  return listing;
}

/**
 * Verifies the on-chain payment and the buyer's signed purchase authorization.
 * The browser cannot choose the price, recipient, chain, or sender.
 */
async function verifyTransaction({ txHash, quote, signature }) {
  if (!TX_HASH_REGEX.test(String(txHash || ''))) {
    throw httpError(400, 'Invalid transaction hash.', 'INVALID_TX_HASH');
  }

  const rpcUrl = process.env.SEPOLIA_RPC_URL;
  if (!rpcUrl) throw httpError(500, 'Payment RPC is not configured.', 'PAYMENT_NOT_CONFIGURED');

  const adminWallet = process.env.ADMIN_WALLET_ADDRESS;
  if (!adminWallet || !ethers.isAddress(adminWallet)) {
    throw httpError(500, 'Payment recipient wallet is not configured.', 'PAYMENT_NOT_CONFIGURED');
  }

  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const network = await provider.getNetwork();
  if (Number(network.chainId) !== CHAIN_ID) {
    throw httpError(400, `Wrong network. Expected chain ${CHAIN_ID}, got ${network.chainId}.`, 'WRONG_NETWORK');
  }

  const [tx, receipt] = await Promise.all([
    provider.getTransaction(txHash),
    provider.getTransactionReceipt(txHash)
  ]);

  if (!tx) throw httpError(400, 'Transaction not found. Wait a few seconds and try again.', 'TX_NOT_FOUND');
  if (!receipt) throw httpError(400, 'Transaction is still pending. Wait a few seconds and try again.', 'TX_PENDING');
  if (receipt.status !== 1) throw httpError(400, 'Transaction failed on the blockchain.', 'TX_FAILED');

  if (String(tx.to || '').toLowerCase() !== adminWallet.toLowerCase()) {
    throw httpError(400, 'Payment was sent to the wrong address.', 'WRONG_RECIPIENT');
  }

  if (tx.value.toString() !== String(quote.amountWei)) {
    throw httpError(400, 'Payment amount does not match the required amount.', 'WRONG_AMOUNT');
  }

  if (!signature) {
    throw httpError(400, 'Wallet signature is required to prove the payment sender.', 'SIGNATURE_REQUIRED');
  }

  const expectedMessage = purchaseMessage({
    listingId: quote.listingId,
    type: quote.type,
    durationDays: quote.durationDays,
    amountWei: quote.amountWei,
    txHash
  });

  let signerAddress;
  try {
    signerAddress = ethers.verifyMessage(expectedMessage, signature);
  } catch {
    throw httpError(400, 'Invalid wallet signature.', 'INVALID_SIGNATURE');
  }

  if (signerAddress.toLowerCase() !== String(tx.from || '').toLowerCase()) {
    throw httpError(403, 'The connected wallet did not send this transaction.', 'SIGNER_MISMATCH');
  }

  return { from: signerAddress.toLowerCase(), receipt };
}

// GET /api/crypto/quote?listing_id=...&type=rent&duration_days=7
router.get('/quote', requireAuth, async (req, res) => {
  try {
    const { listing_id, type = 'rent', duration_days } = req.query;
    if (!listing_id) return res.status(400).json({ error: 'listing_id is required.' });

    const listing = await getListing(listing_id);

    if (listing.seller_id === req.user.id) {
      return res.status(400).json({ error: 'You cannot buy or rent your own listing.', code: 'OWN_LISTING' });
    }

    const quote = await buildQuote({ listing, type, durationDays: duration_days });

    res.json({
      ...quote,
      quoteToken: signQuote(quote),
      currency: 'ETH',
      network: CHAIN_ID === 11155111 ? 'sepolia' : String(CHAIN_ID),
      recipient: process.env.ADMIN_WALLET_ADDRESS || null,
      authorizationTemplate: purchaseMessageTemplate(quote)
    });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code });
    console.error('Quote error:', err);
    res.status(500).json({ error: 'Could not calculate a payment quote.' });
  }
});

// POST /api/crypto/verify-crypto
router.post('/verify-crypto', requireAuth, requireBuyer, async (req, res) => {
  try {
    const { listing_id, type, duration_days, tx_hash, signature, quote_token } = req.body;

    if (!listing_id || !type || !tx_hash || !quote_token) {
      return res.status(400).json({ error: 'listing_id, type, tx_hash, and quote_token are required.' });
    }
    if (!['rent', 'buy'].includes(type)) {
      return res.status(400).json({ error: 'Type must be "rent" or "buy".' });
    }

    const listing = await getListing(listing_id);

    if (listing.seller_id === req.user.id) {
      return res.status(400).json({ error: 'You cannot buy or rent your own listing.', code: 'OWN_LISTING' });
    }

    // The signed quote is the single source of truth for the amount.
    const quote = verifyQuoteToken(quote_token);
    if (quote.listingId !== listing_id || quote.type !== type) {
      return res.status(400).json({ error: 'The payment quote does not match this purchase.' });
    }
    if (type === 'rent' && Number(duration_days) !== Number(quote.durationDays)) {
      return res.status(400).json({ error: 'The rental duration does not match the quote.' });
    }

    // The listing must still be purchasable, even though the price is locked
    // to the quote the buyer already saw.
    if (listing.status !== 'active') {
      return res.status(409).json({ error: 'This listing is no longer available.', code: 'LISTING_INACTIVE' });
    }
    if (type === 'rent' && listing.rent_enabled === false) {
      return res.status(409).json({ error: 'Rental is disabled for this listing.' });
    }
    if (type === 'buy' && listing.buy_enabled === false) {
      return res.status(409).json({ error: 'Buying is disabled for this listing.' });
    }

    const existing = await getPurchasesForListing(req.user.id, listing_id);

    // Block if the user already owns this model (active buy purchase)
    if (existing.some((purchase) => purchase.type === 'buy' && isEntitlementActive(purchase))) {
      return res.status(409).json({ error: 'You already own this model.' });
    }

    // Block if there is an active (non-expired) rental — renewal is only
    // allowed once the previous rental has expired.
    const activeRent = existing.find(
      (purchase) => purchase.type === 'rent' && isEntitlementActive(purchase)
    );
    if (activeRent) {
      return res.status(409).json({ error: 'You already have an active rental for this model.' });
    }

    // The transaction hash may only be used once.
    const { data: usedTransaction } = await supabaseAdmin
      .from('purchases')
      .select('id, buyer_id')
      .eq('tx_hash', tx_hash)
      .maybeSingle();

    if (usedTransaction) {
      if (usedTransaction.buyer_id === req.user.id) {
        return res.status(409).json({ error: 'This transaction has already been processed.' });
      }
      return res.status(409).json({ error: 'This transaction has already been used.' });
    }

    await verifyTransaction({ txHash: tx_hash, quote, signature });

    const apiKey = createApiKey('mm');
    const expiresAt = type === 'rent'
      ? new Date(Date.now() + quote.durationDays * 24 * 60 * 60 * 1000).toISOString()
      : null;

    const purchaseData = {
      buyer_id: req.user.id,
      listing_id,
      type,
      price_paid: quote.baseUsd,
      duration_days: quote.durationDays,
      expires_at: expiresAt,
      api_key: apiKey.hash,
      key_preview: apiKey.preview,
      tx_hash,
      payment_status: 'verified',
      payment_method: 'crypto',
      amount_wei: quote.amountWei,
      platform_commission_wei: quote.platformCommissionWei,
      seller_payout_wei: quote.sellerPayoutWei,
      is_active: true
    };

    const { data: purchase, error } = await supabaseAdmin
      .from('purchases')
      .insert([purchaseData])
      .select()
      .single();
    if (error) throw error;

    const { data: currentListing } = await supabaseAdmin
      .from('listings')
      .select('total_sales')
      .eq('id', listing_id)
      .single();

    const updatePayload = { total_sales: (currentListing?.total_sales || 0) + 1 };

    await supabaseAdmin.from('listings').update(updatePayload).eq('id', listing_id);

    // The raw key is returned exactly once.
    res.status(201).json({
      purchase: {
        ...purchase,
        api_key: undefined,
        key_preview: apiKey.preview
      },
      rawApiKey: apiKey.raw,
      quote,
      message: 'Crypto payment verified successfully'
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    console.error('Crypto purchase error:', err);
    res.status(500).json({ error: err.message || 'Could not verify the crypto payment.' });
  }
});

module.exports = router;
