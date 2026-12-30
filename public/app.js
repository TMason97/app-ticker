const REFRESH_MS = 15_000;
const MAX_SYMBOLS = 20;
const STORAGE_KEY = 'app-ticker.symbols';

const $ = (id) => document.getElementById(id);
const quotes = new Map(); // symbol -> latest quote
let symbols = loadSymbols();
let timer;

function loadSymbols() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (Array.isArray(saved)) return saved.filter((s) => typeof s === 'string').slice(0, MAX_SYMBOLS);
  } catch { /* unreadable list: start with the defaults */ }
  return ['AAPL', 'SPY', 'BTC-USD'];
}

function saveSymbols() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(symbols));
}

async function fetchQuotes(list) {
  const res = await fetch(`/api/quotes?symbols=${list.map(encodeURIComponent).join(',')}`);
  const body = await res.json();
  if (!res.ok) throw new Error(body.error);
  return body.quotes;
}

// --- Formatting ---

const number = (value, decimals) =>
  value.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

function priceText(q) {
  if (q.currency === 'USD') return `$${number(q.price, q.decimals)}`;
  return `${number(q.price, q.decimals)} ${q.currency}`.trim();
}

function direction(q) {
  if (!q.change) return '';
  return q.change > 0 ? 'up' : 'down';
}

function changeText(q) {
  if (q.change === null) return '';
  const sign = q.change > 0 ? '+' : q.change < 0 ? '−' : '';
  return `${sign}${number(Math.abs(q.change), q.decimals)} (${sign}${number(Math.abs(q.changePercent), 2)}%)`;
}

function timeText(ms) {
  const date = new Date(ms);
  const time = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (date.toDateString() === new Date().toDateString()) return time;
  return `${date.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${time}`;
}

function whenText(q) {
  const at = q.priceTime ? timeText(q.priceTime) : 'time unknown';
  if (q.status === 'stale') return `Update failed · price from ${at}`;
  return q.marketOpen === false ? `Market closed · ${at}` : at;
}

// --- Drawing ---

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function drawRow(symbol) {
  const q = quotes.get(symbol);
  const row = el('li');
  const id = el('div', 'id');
  const value = el('div', 'value');
  id.append(el('div', 'symbol', symbol));

  if (q?.price !== undefined) {
    id.append(el('div', 'name', q.name));
    id.append(el('div', q.status === 'stale' ? 'when warn' : 'when', whenText(q)));
    value.append(el('div', 'price', priceText(q)), el('div', `change ${direction(q)}`, changeText(q)));
  } else {
    const text = !q ? 'Loading…' : q.status === 'not_found' ? 'Symbol not found' : 'Price unavailable, retrying';
    id.append(el('div', q ? 'when warn' : 'when', text));
    value.append(el('div', 'price', '—'));
  }

  const remove = el('button', 'remove', '×');
  remove.type = 'button';
  remove.dataset.symbol = symbol;
  remove.setAttribute('aria-label', `Remove ${symbol}`);
  row.append(id, value, remove);
  return row;
}

function drawStrip() {
  const track = $('track');
  const priced = symbols.map((s) => quotes.get(s)).filter((q) => q?.price !== undefined);
  const drawTick = (q) => {
    const tick = el('span', 'tick');
    tick.append(el('strong', '', q.symbol), el('span', '', priceText(q)), el('span', direction(q), changeText(q)));
    return tick;
  };
  track.replaceChildren(...priced.map(drawTick));
  if (!priced.length || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  // Fill the screen, then double it: the animation slides by exactly half, so it loops without a jump.
  const copies = Math.ceil(innerWidth / track.scrollWidth);
  const half = Array.from({ length: copies }, () => priced).flat();
  track.replaceChildren(...[...half, ...half].map(drawTick));
  track.style.setProperty('--duration', `${Math.round(track.scrollWidth / 2 / 50)}s`);
}

function draw() {
  const focused = document.activeElement?.dataset?.symbol;
  $('list').replaceChildren(...symbols.map(drawRow));
  if (focused) $('list').querySelector(`[data-symbol="${CSS.escape(focused)}"]`)?.focus();
  $('empty').hidden = symbols.length > 0;
  drawStrip();
}

// --- Updating ---

async function refresh() {
  clearTimeout(timer);
  if (symbols.length) {
    try {
      for (const q of await fetchQuotes(symbols)) quotes.set(q.symbol, q);
      $('offline').hidden = true;
      $('updated').textContent = `Last checked ${new Date().toLocaleTimeString()}`;
    } catch {
      $('offline').textContent = "Can't reach the ticker's server, so these prices aren't updating. Check that it's still running.";
      $('offline').hidden = false;
    }
  } else {
    $('updated').textContent = '';
  }
  draw();
  clearTimeout(timer);
  if (!document.hidden) timer = setTimeout(refresh, REFRESH_MS);
}

$('add-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const input = $('symbol');
  const symbol = input.value.trim().toUpperCase();
  const say = (text) => { $('message').textContent = text; };
  if (!symbol) return say('Type a symbol first, like MSFT.');
  if (symbols.includes(symbol)) return say(`${symbol} is already on your list.`);
  if (symbols.length >= MAX_SYMBOLS) return say(`Your list is full (${MAX_SYMBOLS}). Remove one first.`);
  if (!/^[A-Z0-9^][A-Z0-9.\-=^]{0,14}$/.test(symbol)) return say(`"${symbol}" isn't a valid symbol.`);

  $('add').disabled = true;
  say(`Looking up ${symbol}…`);
  try {
    const [q] = await fetchQuotes([symbol]);
    if (q.status === 'not_found') return say(`${symbol} was not found. Check the spelling.`);
    if (q.status === 'error') return say(`Couldn't look up ${symbol} just now. Try again shortly.`);
    quotes.set(symbol, q);
    symbols.push(symbol);
    saveSymbols();
    input.value = '';
    say(`Added ${symbol}.`);
    draw();
  } catch {
    say("Couldn't reach the ticker's server. Check that it's still running.");
  } finally {
    $('add').disabled = false;
  }
});

$('list').addEventListener('click', (event) => {
  const symbol = event.target.dataset.symbol;
  if (!symbol) return;
  symbols = symbols.filter((s) => s !== symbol);
  saveSymbols();
  $('message').textContent = `Removed ${symbol}.`;
  draw();
  $('symbol').focus();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) clearTimeout(timer);
  else refresh();
});
addEventListener('resize', drawStrip);

draw();
refresh();
