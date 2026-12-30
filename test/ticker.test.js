import test from 'node:test';
import assert from 'node:assert/strict';
import { createPriceService, normalizeSymbol, parseYahoo } from '../prices.js';
import { createServer } from '../server.js';

const body = (meta = {}) => ({
  chart: { result: [{ meta: {
    regularMarketPrice: 110, previousClose: 100, regularMarketTime: 1500, currency: 'USD', priceHint: 2,
    currentTradingPeriod: { regular: { start: 1000, end: 2000 } }, ...meta,
  } }] },
});
const reply = (status, data) => ({ status, ok: status === 200, json: async () => data });

test('works out the day change', () => {
  const up = parseYahoo('X', body());
  assert.equal(up.change, 10);
  assert.equal(up.changePercent, 10);
  assert.equal(parseYahoo('X', body({ regularMarketPrice: 75 })).changePercent, -25);
});

test('leaves the change blank without a previous close', () => {
  const q = parseYahoo('X', body({ previousClose: undefined }));
  assert.equal(q.change, null);
  assert.equal(q.changePercent, null);
});

test('knows whether the market is open', () => {
  assert.equal(parseYahoo('X', body(), 1500_000).marketOpen, true);
  assert.equal(parseYahoo('X', body(), 2000_000).marketOpen, false);
});

test('rejects a response with no price', () => {
  assert.throws(() => parseYahoo('X', {}));
});

test('cleans up symbols and rejects bad ones', () => {
  assert.equal(normalizeSymbol(' brk-b '), 'BRK-B');
  assert.equal(normalizeSymbol('^gspc'), '^GSPC');
  for (const bad of ['', '../x', 'A B', '<b>', 'A'.repeat(16)]) assert.equal(normalizeSymbol(bad), null);
});

test('reports an unknown symbol without affecting the others', async () => {
  const prices = createPriceService({ fetchImpl: async (url) => (url.includes('NOPE') ? reply(404) : reply(200, body())) });
  const quotes = await prices.getQuotes(['AAPL', 'NOPE']);
  assert.deepEqual(quotes.map((q) => q.status), ['ok', 'not_found']);
});

test('caches prices, then marks the last one stale when an update fails', async (t) => {
  t.mock.method(console, 'error', () => {});
  let clock = 0;
  let calls = 0;
  let down = false;
  const prices = createPriceService({
    now: () => clock,
    cacheMs: 10_000,
    fetchImpl: async () => { calls++; return down ? reply(429) : reply(200, body()); },
  });
  await Promise.all([prices.getQuotes(['X']), prices.getQuotes(['X'])]);
  await prices.getQuotes(['X']);
  assert.equal(calls, 1);

  down = true;
  clock = 10_000;
  const [stale] = await prices.getQuotes(['X']);
  assert.equal(stale.status, 'stale');
  assert.equal(stale.price, 110);

  down = false;
  assert.equal((await prices.getQuotes(['X']))[0].status, 'ok');
});

test('reports an error when there is no earlier price', async (t) => {
  t.mock.method(console, 'error', () => {});
  const prices = createPriceService({ fetchImpl: async () => { throw new Error('offline'); } });
  assert.deepEqual(await prices.getQuotes(['X']), [{ status: 'error', symbol: 'X' }]);
});

test('server answers quotes, refuses bad input, and serves only its own files', async (t) => {
  const server = createServer(createPriceService({ fetchImpl: async () => reply(200, body()) }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.close(); server.closeAllConnections(); });
  const get = (path) => fetch(`http://127.0.0.1:${server.address().port}${path}`);

  const good = await (await get('/api/quotes?symbols=aapl,AAPL,spy')).json();
  assert.deepEqual(good.quotes.map((q) => q.symbol), ['AAPL', 'SPY']);
  assert.equal((await get('/api/quotes')).status, 400);
  assert.equal((await get('/api/quotes?symbols=a%20b')).status, 400);
  const many = Array.from({ length: 21 }, (_, i) => `S${i}`).join(',');
  assert.equal((await get(`/api/quotes?symbols=${many}`)).status, 400);
  assert.equal((await get('/')).status, 200);
  assert.equal((await get('/theme.js')).status, 200);
  assert.equal((await get('/server.js')).status, 404);
});
