# App Ticker

A small page that shows live prices for the symbols you pick. It runs on your own computer and does no trading.

## Run it

You need [Node.js](https://nodejs.org) 20 or newer. There is nothing else to install.

On Windows, double-click `Launch App Ticker.bat`. It starts the ticker and opens it in your browser. Close its window to stop the ticker.

Or start it from a terminal:

```
npm start
```

Then open http://localhost:5180. Press Ctrl+C in the terminal to stop it. Set `PORT` to use a different port.

## Use it

- Add symbols as Yahoo Finance writes them: `AAPL`, `BRK-B`, `BTC-USD`, `^GSPC`.
- Your list (up to 20 symbols) is saved in your browser.
- Use the button at the top right to switch between light and dark mode. Until you do, the page follows your computer's setting.
- Prices refresh every 15 seconds while the page is visible. Hover over the strip to pause it.

## About the prices

Prices come from Yahoo Finance's unofficial feed. They can be delayed, and the feed can change or stop without notice, so don't use them to time trades. Stock prices are from the regular session and don't include pre-market or after-hours moves.

To use another provider, change `fetchYahoo()` and `parseYahoo()` in `prices.js`.

## Test it

```
npm test
```

The tests use made-up responses, so they work offline.
