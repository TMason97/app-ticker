@echo off
title App Ticker - close this window to stop
cd /d "%~dp0"
set "PORT=5180"

rem Already running? Just open the page.
curl -s -m 3 http://127.0.0.1:%PORT%/ 2>nul | findstr /c:"<title>App Ticker</title>" >nul
if not errorlevel 1 (
  echo The ticker is already running. Opening it in your browser.
  start "" http://localhost:%PORT%
  exit /b 0
)

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Install it from https://nodejs.org and try again.
  pause
  exit /b 1
)

echo Keep this window open while you use the ticker. Close it to stop.
node server.js --open
echo.
echo The ticker stopped.
pause
