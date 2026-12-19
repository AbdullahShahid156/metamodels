/**
 * mock-rpc.js — Controllable mock Ethereum JSON-RPC endpoint.
 *
 * Used for fault-injection evaluation: we cannot send real (wrong-recipient /
 * wrong-amount / failed) transactions from the platform wallet, so we replay
 * adversarial transaction scenarios against the REAL verification code by
 * pointing a second API instance at this mock.
 *
 * Control plane: POST http://127.0.0.1:8545/__set
 *   { chainId, tx: { hash, from, to, value }, receipt: { status } }
 */
const http = require('http');

const state = {
  chainId: '0xaa36a7', // 11155111 (Sepolia)
  tx: {
    hash: '0x' + '11'.repeat(32),
    from: '0x0000000000000000000000000000000000000001',
    to: '0x0000000000000000000000000000000000000002',
    value: '0x0'
  },
  receipt: { status: '0x1' }
};

const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    // Control plane
    if (req.method === 'POST' && req.url === '/__set') {
      try {
        const cfg = JSON.parse(body || '{}');
        if (cfg.chainId) state.chainId = cfg.chainId;
        if (cfg.tx) Object.assign(state.tx, cfg.tx);
        if (cfg.receipt) Object.assign(state.receipt, cfg.receipt);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, state }));
      } catch (e) {
        res.writeHead(400); res.end(String(e));
      }
      return;
    }

    // JSON-RPC
    let rpc = {};
    try { rpc = JSON.parse(body || '{}'); } catch { /* ignore */ }
    const method = rpc.method;
    let result = null;

    switch (method) {
      case 'eth_chainId':
        result = state.chainId;
        break;
      case 'eth_getTransactionByHash':
        result = (rpc.params && rpc.params[0] && rpc.params[0].toLowerCase() === state.tx.hash.toLowerCase())
          ? {
              hash: state.tx.hash,
              from: state.tx.from,
              to: state.tx.to,
              value: state.tx.value,
              nonce: '0x1',
              blockNumber: '0x10',
              blockHash: '0x' + '22'.repeat(32),
              transactionIndex: '0x0',
              gas: '0x5208',
              gasPrice: '0x3b9aca00',
              input: '0x'
            }
          : null;
        break;
      case 'eth_getTransactionReceipt':
        result = (rpc.params && rpc.params[0] && rpc.params[0].toLowerCase() === state.tx.hash.toLowerCase())
          ? {
              transactionHash: state.tx.hash,
              status: state.receipt.status,
              blockNumber: '0x10',
              blockHash: '0x' + '22'.repeat(32),
              gasUsed: '0x5208',
              cumulativeGasUsed: '0x5208',
              logs: [],
              logsBloom: '0x' + '00'.repeat(256),
              transactionIndex: '0x0',
              contractAddress: null
            }
          : null;
        break;
      case 'eth_blockNumber':
        result = '0x10';
        break;
      default:
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id, error: { code: -32601, message: 'Method not found: ' + method } }));
        return;
    }

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id, result }));
  });
});

server.listen(8545, '127.0.0.1', () => {
  console.log('Mock Sepolia RPC listening on http://127.0.0.1:8545');
});
