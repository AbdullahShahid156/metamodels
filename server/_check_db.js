require('dotenv').config();
const { createClient } = require('@supabase/supabase-js');
const s = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
(async () => {
  for (const t of ['profiles', 'listings', 'purchases', 'api_keys', 'reviews']) {
    const { count, error } = await s.from(t).select('*', { count: 'exact', head: true });
    console.log(t, error ? ('ERR ' + error.message) : ('count=' + count));
  }
  const { data: l, error: le } = await s.from('listings').select('id,name,slug,category,type,status,model_card_url,showcase_images,rent_price,buy_price,seller_id,created_at').order('created_at', { ascending: false });
  console.log('\nLISTINGS:', le ? le.message : '');
  for (const x of (l || [])) console.log(JSON.stringify({ id: x.id, name: x.name, slug: x.slug, cat: x.category, type: x.type, status: x.status, cid: x.model_card_url, imgs: x.showcase_images?.length, rent: x.rent_price, buy: x.buy_price }));
  const { data: p, error: pe } = await s.from('purchases').select('id,buyer_id,listing_id,type,is_active,expires_at,payment_method,amount_wei,api_key,key_preview,tx_hash,created_at').order('created_at', { ascending: false }).limit(10);
  console.log('\nPURCHASES:', pe ? pe.message : '');
  for (const x of (p || [])) console.log(JSON.stringify({ ...x, api_key: x.api_key ? String(x.api_key).slice(0, 14) + '...' : null }));
  const { data: rpc, error: re } = await s.rpc('exec_sql', { sql: 'SELECT 1 as ok' });
  console.log('\nexec_sql RPC:', re ? ('ERR ' + re.message) : JSON.stringify(rpc));
  const { data: rpc2, error: re2 } = await s.rpc('exec_sql', { query: 'SELECT 1 as ok' });
  console.log('exec_sql(query) RPC:', re2 ? ('ERR ' + re2.message) : JSON.stringify(rpc2));
})().catch(e => { console.error(e); process.exit(1); });
