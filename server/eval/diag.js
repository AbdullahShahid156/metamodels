require('dotenv').config();
const { createClient } = require('@supabase/supabase-js');

const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false }
});

(async () => {
  // 1. Which key am I actually using?
  const jwt = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const payload = JSON.parse(Buffer.from(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString());
  console.log('key role claim:', payload.role, '| url:', process.env.SUPABASE_URL.slice(0, 30) + '...');

  // 2. Can service role see purchases?
  const { data: ps, error: pe, count } = await admin.from('purchases').select('id, buyer_id, listing_id, tx_hash', { count: 'exact' });
  console.log('purchases visible:', ps?.length, '| count:', count, '| err:', pe?.message || 'none');

  // 3. FK targets
  const { data: ls } = await admin.from('listings').select('id, seller_id').eq('status', 'active').limit(1);
  const { data: pr } = await admin.from('profiles').select('id').limit(1);
  console.log('listing target:', ls?.[0]?.id, '| profile target:', pr?.[0]?.id);
  if (!ls?.[0] || !pr?.[0]) { console.log('no FK targets'); process.exit(1); }

  const row = {
    buyer_id: pr[0].id,
    listing_id: ls[0].id,
    type: 'buy',
    price_paid: 1,
    api_key: 'diag' + Date.now(),
    key_preview: 'diag...',
    tx_hash: '0x' + Date.now().toString(16).padStart(64, '0'),
    payment_status: 'verified',
    payment_method: 'crypto',
    amount_wei: '1',
    is_active: true
  };

  // 4. INSERT without RETURNING
  const r1 = await admin.from('purchases').insert([row]);
  console.log('insert (no returning):', r1.error ? 'ERR: ' + r1.error.message : 'OK');

  // 5. INSERT with RETURNING (same as app + attack-tests)
  const row2 = { ...row, tx_hash: '0x' + (Date.now() + 1).toString(16).padStart(64, '0') };
  const r2 = await admin.from('purchases').insert([row2]).select().single();
  console.log('insert (with returning):', r2.error ? 'ERR: ' + r2.error.message : 'OK id=' + r2.data?.id);

  // 6. cleanup whatever got in
  await admin.from('purchases').delete().eq('api_key', row.api_key);
  await admin.from('purchases').delete().eq('api_key', row2.api_key);
  console.log('cleanup done');
  process.exit(0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
