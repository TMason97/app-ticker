// Price lookup. To switch providers, replace fetchYahoo() and parseYahoo();
// everything else only relies on the quote shape parseYahoo() returns.

const SYMBOL_PATTERN = /^[A-Z0-9^][A-Z0-9.\-=^]{0,14}$/;

export function normalizeSymbol(input) {
  const symbol = String(input ?? '').trim().toUpperCase();
  return SYMBOL_PATTERN.test(symbol) ? symbol : null;
}

export class SymbolNotFoundError extends Error {}

export function parseYahoo(symbol, body, nowMs = Date.now()) {
  const meta = body?.chart?.result?.[0]?.meta;
  const price = meta?.regularMarketPrice;
  if (!Number.isFinite(price)) throw new Error('Price source sent no price');

  const previousClose = meta.previousClose ?? meta.chartPreviousClose;
  const hasPrevious = Number.isFinite(previousClose) && previousClose > 0;
  const session = meta.currentTradingPeriod?.regular;
  const nowSec = nowMs / 1000;

  return {
    symbol,
    name: meta.shortName || meta.longName || '',
    currency: meta.currency || '',
    decimals: Math.min(Math.max(meta.priceHint ?? 2, 2), 8),
    price,
    change: hasPrevious ? price - previousClose : null,
    changePercent: hasPrevious ? ((price - previousClose) / previousClose) * 100 : null,
    // When the price was last set by the market, not when we asked for it.
    priceTime: Number.isFinite(meta.regularMarketTime) ? meta.regularMarketTime * 1000 : null,
    marketOpen: session ? nowSec >= session.start && nowSec < session.end : null,
  };
}

async function fetchYahoo(symbol, fetchImpl) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1d`;
  const res = await fetchImpl(url, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout(8000),
  });
  if (res.status === 404) throw new SymbolNotFoundError(symbol);
  if (!res.ok) throw new Error(`Price source answered ${res.status}`);
  return res.json();
}

export function createPriceService({ fetchImpl = fetch, now = Date.now, cacheMs = 10_000 } = {}) {
  const cache = new Map(); // symbol -> { quote, at }
  const pending = new Map(); // symbol -> promise, so simultaneous requests share one lookup

  async function lookUp(symbol) {
    try {
      const quote = parseYahoo(symbol, await fetchYahoo(symbol, fetchImpl), now());
      cache.set(symbol, { quote, at: now() });
      return { status: 'ok', ...quote };
    } catch (err) {
      if (err instanceof SymbolNotFoundError) return { status: 'not_found', symbol };
      console.error(`${symbol}: ${err.message}`);
      const last = cache.get(symbol);
      // Keep showing the last known price, but say it is stale.
      return last ? { status: 'stale', ...last.quote } : { status: 'error', symbol };
    }
  }

  function getQuote(symbol) {
    const hit = cache.get(symbol);
    if (hit && now() - hit.at < cacheMs) return Promise.resolve({ status: 'ok', ...hit.quote });
    if (!pending.has(symbol)) {
      pending.set(symbol, lookUp(symbol).finally(() => pending.delete(symbol)));
    }
    return pending.get(symbol);
  }

  return { getQuotes: (symbols) => Promise.all(symbols.map(getQuote)) };
}
