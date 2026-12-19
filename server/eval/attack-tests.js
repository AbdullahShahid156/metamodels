/**
 * attack-tests.js — Adversarial evaluation harness for MetaModels.
 *
 * Runs 16 attack scenarios against the REAL verification code and records
 * whether each attack is blocked, by which mechanism, and with what response.
 *
 * Usage:  node eval/attack-tests.js          (from server/)
 * Output: eval/results.json
 *
 * Targets:
 *   API1 = instance with the real Sepolia RPC      (port 5000)
 *   API2 = instance with the mock/fault RPC        (port 5001)  [mock-rpc.js]
 */
require('dotenv').config();
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { ethers } = require('ethers');
const { createClient } = require('@supabase/supabase-js');

const API1 = 'http://localhost:5000';
const API2 = 'http://localhost:5001';
const MOCK = 'http://127.0.0.1:8545';

const SUPABASE_URL = process.env.SUPABASE_URL;
const ANON = process.env.SUPABASE_ANON_KEY;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ADMIN_WALLET = process.env.ADMIN_WALLET_ADDRESS;
const QUOTE_SECRET = process.env.QUOTE_SECRET || SERVICE;

const admin = createClient(SUPABASE_URL, SERVICE, { auth: { persistSession: false } });

const results = [];
const log = (...a) => console.log(...a);

async function run(id, area, name, expected, fn) {
  process.stdout.write(`  [${id}] ${name} ... `);
  try {
    const r = await fn(); // { status, code|detail, pass }
    const pass = r.pass !== false;
    results.push({ id, area, name, expected, status: r.status, code: r.code || r.detail || '', pass });
    log(pass ? `PASS (HTTP ${r.status}, ${r.code || r.detail || ''})` : `FAIL (HTTP ${r.status}, ${r.code || r.detail || ''}) — expected ${expected}`);
  } catch (e) {
    results.push({ id, area, name, expected, status: 'ERROR', code: e.message, pass: false });
    log(`ERROR: ${e.message}`);
  }
}

async function jsonFetch(url, opts = {}) {
  const res = await fetch(url, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) }
  });
  let body = null;
  try { body = await res.json(); } catch { /* non-json */ }
  return { status: res.status, body };
}

// ---------- fixtures ----------
const stamp = Date.now();
const BUYER_EMAIL = `eval_buyer_${stamp}@metamodels.test`;
const SELLER_EMAIL = `eval_seller_${stamp}@metamodels.test`;
const VICTIM_EMAIL = `eval_victim_${stamp}@metamodels.test`;
const PASSWORD = 'Eval-Test-P@ssw0rd!';

let buyerJwt = null, sellerJwt = null;
let fixtureListing = null;
let fixturePurchase = null;
let e2ListingId = null; // listing created by the E2 self-approval attempt
let rawApiKey = null, hashApiKey = null;

async function createUser(email) {
  const { data, error } = await admin.auth.admin.createUser({
    email, password: PASSWORD, email_confirm: true
  });
  if (error) throw new Error(`createUser: ${error.message}`);
  return data.user;
}

// Sign in on a FRESH anon client: signInWithPassword() would otherwise attach
// the user session to the shared service-role client and every later fixture
// write would run with the wrong role.
async function signIn(email) {
  const c = createClient(SUPABASE_URL, ANON, { auth: { persistSession: false } });
  const { data, error } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(`signIn: ${error.message}`);
  return data.session.access_token;
}

async function setup() {
  log('== Setup: fixtures ==');
  const buyer = await createUser(BUYER_EMAIL);
  const seller = await createUser(SELLER_EMAIL);
  const victim = await createUser(VICTIM_EMAIL);

  // seller needs role=seller|both (service role bypasses the protection trigger by design)
  await admin.from('profiles').update({ role: 'both' }).eq('id', seller.id);

  const { data: listing, error: lerr } = await admin.from('listings').insert([{
    seller_id: seller.id,
    name: `Eval Fixture Model ${stamp}`,
    slug: `eval-fixture-${stamp}`,
    category: 'text',
    type: 'model',
    description: 'Evaluation fixture listing created by attack-tests.js',
    status: 'active',
    rent_enabled: true,
    buy_enabled: true,
    rent_price: 10,
    buy_price: 100,
    model_card_url: 'QmEvalFixtureCID000000000000000000000000000000'
  }]).select().single();
  if (lerr) throw new Error(`listing: ${lerr.message}`);
  fixtureListing = listing;

  // Replay + API-key fixtures
  rawApiKey = 'mm_' + crypto.randomBytes(24).toString('hex');
  hashApiKey = crypto.createHash('sha256').update(rawApiKey).digest('hex');
  const replayTx = '0x' + 'ab'.repeat(32);

  const { data: purchase, error: perr } = await admin.from('purchases').insert([{
    buyer_id: victim.id,
    listing_id: listing.id,
    type: 'buy',
    price_paid: 100,
    api_key: hashApiKey,
    key_preview: rawApiKey.slice(0, 11) + '...',
    tx_hash: replayTx,
    payment_status: 'verified',
    payment_method: 'crypto',
    amount_wei: '10000000000000000',
    is_active: true
  }]).select().single();
  if (perr) throw new Error(`purchase: ${perr.message}`);
  fixturePurchase = purchase;

  // Sign in only after all service-role fixture writes are done.
  buyerJwt = await signIn(BUYER_EMAIL);
  sellerJwt = await signIn(SELLER_EMAIL);

  log(`  buyer=${buyer.id} seller=${seller.id} listing=${listing.id} purchase=${purchase.id}`);
}

// ---------- quote helpers ----------
async function getQuote(api = API1, jwt = buyerJwt, listingId = fixtureListing.id) {
  const r = await jsonFetch(
    `${api}/api/crypto/quote?listing_id=${listingId}&type=rent&duration_days=1`,
    { headers: { Authorization: `Bearer ${jwt}` } }
  );
  if (r.status !== 200) throw new Error(`quote failed: ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
}

function craftToken(payload, secret = QUOTE_SECRET) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

const DUMMY_SIG = '0x' + 'ab'.repeat(65);

async function verify(api, { jwt, listingId = fixtureListing.id, type = 'rent', duration_days = 1, tx_hash, signature = DUMMY_SIG, quote_token }) {
  return jsonFetch(`${api}/api/crypto/verify-crypto`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${jwt}` },
    body: JSON.stringify({ listing_id: listingId, type, duration_days, tx_hash, signature, quote_token })
  });
}

async function mockSet(cfg) {
  await fetch(`${MOCK}/__set`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cfg) });
}

const isStatus = (r, ...codes) => r.status && codes.includes(r.status);

// ---------- main ----------
(async () => {
  await setup();

  log('\n== Tier A: Quote integrity (HMAC) ==');

  await run('A1', 'Quote integrity', 'Tampered amount inside signed quote', '400 INVALID_QUOTE', async () => {
    const q = await getQuote();
    const [body, sig] = q.quoteToken.split('.');
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    payload.amountWei = '1'; // attacker pays 1 wei
    // Re-encode the body but KEEP the original signature → HMAC must fail.
    const tamperedBody = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const evil = `${tamperedBody}.${sig}`;
    const r = await verify(API1, { jwt: buyerJwt, tx_hash: '0x' + 'cd'.repeat(32), quote_token: evil });
    return { status: r.status, code: r.body?.code, pass: r.status === 400 && r.body?.code === 'INVALID_QUOTE' };
  });

  await run('A2', 'Quote integrity', 'Quote signed with attacker-controlled secret', '400 INVALID_QUOTE', async () => {
    const q = await getQuote();
    const [body] = q.quoteToken.split('.');
    const evil = `${body}.${crypto.createHmac('sha256', 'attacker-secret').update(body).digest('base64url')}`;
    const r = await verify(API1, { jwt: buyerJwt, tx_hash: '0x' + 'cd'.repeat(32), quote_token: evil });
    return { status: r.status, code: r.body?.code, pass: r.status === 400 && r.body?.code === 'INVALID_QUOTE' };
  });

  await run('A3', 'Quote integrity', 'Expired quote replayed after 15-minute TTL', '400 QUOTE_EXPIRED', async () => {
    const q = await getQuote();
    const [body] = q.quoteToken.split('.');
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    payload.exp = Date.now() - 60_000;
    const evil = craftToken(payload, QUOTE_SECRET); // correctly signed, but expired
    const r = await verify(API1, { jwt: buyerJwt, tx_hash: '0x' + 'cd'.repeat(32), quote_token: evil });
    return { status: r.status, code: r.body?.code, pass: r.status === 400 && r.body?.code === 'QUOTE_EXPIRED' };
  });

  log('\n== Tier B: Transaction field validation (real Sepolia RPC) ==');

  await run('B1', 'Tx validation', 'Malformed transaction hash', '400 INVALID_TX_HASH', async () => {
    const q = await getQuote();
    const r = await verify(API1, { jwt: buyerJwt, tx_hash: 'not-a-tx-hash', quote_token: q.quoteToken });
    return { status: r.status, code: r.body?.code, pass: r.status === 400 && r.body?.code === 'INVALID_TX_HASH' };
  });

  await run('B2', 'Tx validation', 'Well-formed but non-existent transaction hash', '400 TX_NOT_FOUND', async () => {
    const q = await getQuote();
    const r = await verify(API1, { jwt: buyerJwt, tx_hash: '0x' + crypto.randomBytes(32).toString('hex'), quote_token: q.quoteToken });
    return { status: r.status, code: r.body?.code, pass: r.status === 400 && r.body?.code === 'TX_NOT_FOUND' };
  });

  await run('B3', 'Tx validation', 'Real Sepolia transaction sent to an unrelated address', '400 WRONG_RECIPIENT', async () => {
    const q = await getQuote();
    // Grab a genuine, confirmed Sepolia transaction from the tip of the chain.
    const provider = new ethers.JsonRpcProvider(process.env.SEPOLIA_RPC_URL);
    let realTx = null;
    const tip = await provider.getBlockNumber();
    for (let n = tip; n > tip - 15 && !realTx; n--) {
      const block = await provider.getBlock(n, true);
      if (block && block.prefetchedTransactions && block.prefetchedTransactions.length) {
        realTx = block.prefetchedTransactions.find((t) => t.to && t.to.toLowerCase() !== ADMIN_WALLET.toLowerCase()) || block.prefetchedTransactions[0];
      }
    }
    if (!realTx) throw new Error('could not fetch a real Sepolia transaction');
    const r = await verify(API1, { jwt: buyerJwt, tx_hash: realTx.hash, quote_token: q.quoteToken });
    return { status: r.status, code: r.body?.code, pass: r.status === 400 && r.body?.code === 'WRONG_RECIPIENT' };
  });

  log('\n== Tier C: On-chain binding (fault-injected mock RPC, real verification code) ==');
  // A second API instance runs against mock-rpc.js; the verification code path
  // is identical, only the chain responses are adversarial.

  await run('C1', 'Chain binding', 'Transaction to platform wallet with WRONG amount', '400 WRONG_AMOUNT', async () => {
    const q = await getQuote();
    const hash = '0x' + 'a1'.repeat(32);
    await mockSet({
      chainId: '0xaa36a7',
      tx: { hash, to: ADMIN_WALLET, from: '0x1111111111111111111111111111111111111111', value: '0x1' },
      receipt: { status: '0x1' }
    });
    const r = await verify(API2, { jwt: buyerJwt, tx_hash: hash, quote_token: q.quoteToken });
    return { status: r.status, code: r.body?.code, pass: r.status === 400 && r.body?.code === 'WRONG_AMOUNT' };
  });

  await run('C2', 'Chain binding', 'Signature produced by a DIFFERENT wallet than tx sender', '403 SIGNER_MISMATCH', async () => {
    const q = await getQuote();
    const hash = '0x' + 'a2'.repeat(32);
    const sender = ethers.Wallet.createRandom();      // wallet that "sent" the tx
    const impostor = ethers.Wallet.createRandom();    // wallet that signs the authorization
    await mockSet({
      chainId: '0xaa36a7',
      tx: { hash, to: ADMIN_WALLET, from: sender.address, value: '0x' + BigInt(q.amountWei).toString(16) },
      receipt: { status: '0x1' }
    });
    const message = [
      'MetaModels purchase authorization',
      `Listing: ${fixtureListing.id}`,
      'Type: rent',
      'Duration days: 1',
      `Amount wei: ${q.amountWei}`,
      `Transaction: ${hash.toLowerCase()}`
    ].join('\n');
    const sig = await impostor.signMessage(message);
    const r = await verify(API2, { jwt: buyerJwt, tx_hash: hash, signature: sig, quote_token: q.quoteToken });
    return { status: r.status, code: r.body?.code, pass: r.status === 403 && r.body?.code === 'SIGNER_MISMATCH' };
  });

  await run('C3', 'Chain binding', 'Failed transaction (receipt.status = 0)', '400 TX_FAILED', async () => {
    const q = await getQuote();
    const hash = '0x' + 'a3'.repeat(32);
    await mockSet({
      chainId: '0xaa36a7',
      tx: { hash, to: ADMIN_WALLET, from: '0x1111111111111111111111111111111111111111', value: '0x' + BigInt(q.amountWei).toString(16) },
      receipt: { status: '0x0' }
    });
    const r = await verify(API2, { jwt: buyerJwt, tx_hash: hash, quote_token: q.quoteToken });
    return { status: r.status, code: r.body?.code, pass: r.status === 400 && r.body?.code === 'TX_FAILED' };
  });

  await run('C4', 'Chain binding', 'Payment attempted on wrong chain (mainnet)', '400 WRONG_NETWORK', async () => {
    const q = await getQuote();
    const hash = '0x' + 'a4'.repeat(32);
    await mockSet({ chainId: '0x1', tx: { hash }, receipt: { status: '0x1' } });
    const r = await verify(API2, { jwt: buyerJwt, tx_hash: hash, quote_token: q.quoteToken });
    return { status: r.status, code: r.body?.code, pass: r.status === 400 && r.body?.code === 'WRONG_NETWORK' };
  });

  log('\n== Tier D: Replay & duplication ==');

  await run('D1', 'Replay', 'Same transaction hash submitted twice', '409 already used', async () => {
    const q = await getQuote();
    const r = await verify(API1, { jwt: buyerJwt, tx_hash: fixturePurchase.tx_hash, quote_token: q.quoteToken });
    return { status: r.status, detail: (r.body?.error || '').slice(0, 60), pass: r.status === 409 };
  });

  await run('D2', 'Duplication', 'Buyer attempts to rent their OWN listing', '400 OWN_LISTING', async () => {
    const r = await jsonFetch(`${API1}/api/crypto/quote?listing_id=${fixtureListing.id}&type=rent&duration_days=1`, {
      headers: { Authorization: `Bearer ${sellerJwt}` }
    });
    return { status: r.status, code: r.body?.code, pass: r.status === 400 && r.body?.code === 'OWN_LISTING' };
  });

  log('\n== Tier E: Data-layer guards (RLS + triggers, direct PostgREST) ==');

  const restHeaders = (jwt) => ({
    'Content-Type': 'application/json',
    apikey: ANON,
    Authorization: `Bearer ${jwt}`,
    Prefer: 'return=representation'
  });

  await run('E1', 'Privilege escalation', 'User sets own role to admin via API', 'trigger EXCEPTION', async () => {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${(await admin.auth.getUser(buyerJwt)).data.user.id}`, {
      method: 'PATCH',
      headers: restHeaders(buyerJwt),
      body: JSON.stringify({ role: 'admin', is_admin: true })
    });
    const txt = await res.text();
    const blocked = res.status >= 400 && /not allowed to change role or admin/i.test(txt);
    return { status: res.status, detail: blocked ? 'RAISED: role/is_admin protected' : txt.slice(0, 80), pass: blocked };
  });

  await run('E2', 'Self-approval', 'Seller inserts a listing with status=active', "status forced to 'pending'", async () => {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/listings`, {
      method: 'POST',
      headers: restHeaders(sellerJwt),
      body: JSON.stringify({
        seller_id: (await admin.auth.getUser(sellerJwt)).data.user.id,
        name: `Self-approve attempt ${stamp}`,
        slug: `self-approve-${stamp}`,
        category: 'text',
        type: 'model',
        description: 'attempt to bypass moderation',
        status: 'active',
        rent_price: 5,
        buy_price: 50
      })
    });
    const rows = await res.json();
    const row = Array.isArray(rows) ? rows[0] : null;
    if (row) e2ListingId = row.id;
    return { status: res.status, detail: row ? `inserted with status='${row.status}'` : JSON.stringify(rows).slice(0, 80), pass: res.status < 300 && row && row.status === 'pending' };
  });

  await run('E1b', 'Privilege escalation', 'User grants self is_admin only', '400 trigger EXCEPTION', async () => {
    const uid = (await admin.auth.getUser(buyerJwt)).data.user.id;
    const res = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${uid}`, {
      method: 'PATCH',
      headers: restHeaders(buyerJwt),
      body: JSON.stringify({ is_admin: true })
    });
    const txt = await res.text();
    const blocked = res.status >= 400 && /not allowed to change role or admin/i.test(txt);
    return { status: res.status, detail: blocked ? 'RAISED by trigger' : txt.slice(0, 60) || '204 no content', pass: blocked };
  });

  await run('E3', 'Self-approval', 'Seller flips own listing status (post-insert)', '400 trigger EXCEPTION', async () => {
    // Patch the E2-created listing (seller-owned), never the fixture listing,
    // so a missing trigger cannot disable later tests.
    const res = await fetch(`${SUPABASE_URL}/rest/v1/listings?id=eq.${e2ListingId}`, {
      method: 'PATCH',
      headers: restHeaders(sellerJwt),
      body: JSON.stringify({ status: 'paused' })
    });
    const txt = await res.text();
    const blocked = res.status >= 400 && /not allowed to change status/i.test(txt);
    return { status: res.status, detail: blocked ? 'RAISED by trigger' : txt.slice(0, 60) || '200 updated', pass: blocked };
  });

  log('\n== Tier F: API key & abuse controls ==');

  await run('F1', 'API key', 'Leaked DB hash submitted as x-api-key', '401 INVALID_API_KEY', async () => {
    const r = await jsonFetch(`${API1}/api/inference/run`, {
      method: 'POST',
      headers: { 'x-api-key': hashApiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ listing_id: fixtureListing.id, messages: [{ role: 'user', content: 'hi' }] })
    });
    return { status: r.status, code: r.body?.code, pass: r.status === 401 };
  });

  await run('F2', 'API key', 'Genuine raw key passes auth (control)', 'not 401 (auth OK)', async () => {
    const r = await jsonFetch(`${API1}/api/inference/run`, {
      method: 'POST',
      headers: { 'x-api-key': rawApiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ listing_id: fixtureListing.id, messages: [{ role: 'user', content: 'hi' }] })
    });
    // auth+entitlement succeed; downstream fails only because Ollama/model offline
    return { status: r.status, code: r.body?.code || 'ok', pass: r.status !== 401 && r.status !== 403 };
  });

  await run('F3', 'Rate limiting', '35 rapid hits on /api/auth endpoint', '429 after limit', async () => {
    let saw429 = false, last = 0;
    for (let i = 0; i < 35; i++) {
      const r = await jsonFetch(`${API1}/api/auth/resend-otp`, { method: 'POST', body: JSON.stringify({ email: 'nobody@metamodels.test' }) });
      last = r.status;
      if (r.status === 429) { saw429 = true; break; }
    }
    return { status: last, detail: saw429 ? '429 returned within 35 requests' : 'no 429 seen', pass: saw429 };
  });

  // ---------- summary ----------
  const passed = results.filter((r) => r.pass).length;
  const summary = {
    date: new Date().toISOString(),
    total: results.length,
    passed,
    blockedRate: `${Math.round((passed / results.length) * 100)}%`,
    results
  };
  const out = path.join(__dirname, 'results.json');
  fs.writeFileSync(out, JSON.stringify(summary, null, 2));
  log(`\n==== SUMMARY: ${passed}/${results.length} attack scenarios handled as designed (${summary.blockedRate}) ====`);
  log(`Written: ${out}`);

  // ---------- cleanup ----------
  log('\n== Cleanup ==');
  try {
    await admin.from('purchases').delete().eq('id', fixturePurchase.id);
    await admin.from('listings').delete().eq('id', fixtureListing.id);
    if (e2ListingId) await admin.from('listings').delete().eq('id', e2ListingId);
    for (const email of [BUYER_EMAIL, SELLER_EMAIL, VICTIM_EMAIL]) {
      const { data } = await admin.auth.admin.listUsers();
      const u = (data.users || []).find((x) => x.email === email);
      if (u) await admin.auth.admin.deleteUser(u.id);
    }
    log('  fixtures removed');
  } catch (e) {
    log('  cleanup warning:', e.message);
  }
  process.exit(0);
})().catch((e) => {
  console.error('FATAL:', e);
  process.exit(1);
});
