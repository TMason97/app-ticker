import http from 'node:http';
import { exec } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createPriceService, normalizeSymbol } from './prices.js';

export const MAX_SYMBOLS = 20;

const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/theme.js': ['theme.js', 'text/javascript; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
};

export function createServer(prices = createPriceService()) {
  return http.createServer(async (req, res) => {
    const send = (status, type, body) => {
      res.writeHead(status, {
        'Content-Type': type,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'self'; img-src 'self' data:",
      });
      res.end(body);
    };
    const sendJson = (status, data) => send(status, 'application/json', JSON.stringify(data));

    try {
      if (req.method !== 'GET') return sendJson(405, { error: 'Only GET is supported' });
      const url = new URL(req.url, 'http://localhost');

      if (url.pathname === '/api/quotes') {
        const raw = (url.searchParams.get('symbols') ?? '').split(',').filter((s) => s.trim());
        const symbols = [...new Set(raw.map(normalizeSymbol))];
        if (!symbols.length) return sendJson(400, { error: 'No symbols given' });
        if (symbols.includes(null)) return sendJson(400, { error: 'Invalid symbol' });
        if (symbols.length > MAX_SYMBOLS) return sendJson(400, { error: `At most ${MAX_SYMBOLS} symbols` });
        return sendJson(200, { quotes: await prices.getQuotes(symbols) });
      }

      const file = FILES[url.pathname];
      if (!file) return sendJson(404, { error: 'Not found' });
      return send(200, file[1], await readFile(new URL(`./public/${file[0]}`, import.meta.url)));
    } catch (err) {
      console.error(err);
      if (!res.headersSent) sendJson(500, { error: 'Something went wrong' });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT) || 5180;
  const server = createServer();
  server.on('error', (err) => {
    console.error(err.code === 'EADDRINUSE' ? `Port ${port} is already in use. Is the ticker already running?` : err);
    process.exit(1);
  });
  // 127.0.0.1 keeps it reachable from this computer only.
  server.listen(port, '127.0.0.1', () => {
    const url = `http://localhost:${port}`;
    console.log(`Ticker running at ${url}`);
    // Used by "Launch App Ticker.bat", so the browser opens only once the page is ready.
    if (process.argv.includes('--open') && process.platform === 'win32') exec(`start "" ${url}`);
  });
}
