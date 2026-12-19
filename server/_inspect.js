require('dotenv').config();
const { createClient } = require('@supabase/supabase-js');
const s = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

(async () => {
  for (const t of ['profiles', 'listings', 'purchases', 'api_keys', 'reviews']) {
    const { data, error } = await s.from(t).select('*').limit(1);
    console.log('\n' + t + ':', error ? 'ERR ' + error.message : (data && data[0] ? Object.keys(data[0]).join(', ') : 'empty'));
  }
  for (const fn of ['exec_sql', 'get_schema']) {
    const { data, error } = await s.rpc(fn, fn === 'exec_sql' ? { sql: 'select 1 as ok' } : {});
    console.log('\nrpc ' + fn + ':', error ? 'ERR ' + error.message : JSON.stringify(data));
  }
  console.log('\nENV KEYS:', Object.keys(process.env).filter(k => /SUPABASE|PINATA|ALCHEMY|SEPOLIA|WALLET|OLLAMA|IPFS|CORS|ETH/i.test(k)).sort().join(', '));
})().catch(e => { console.error(e); process.exit(1); });
