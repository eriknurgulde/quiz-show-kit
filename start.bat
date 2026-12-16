@echo off
rem Start the quiz server. Double-click, or: start.bat games\mini
rem Keep this window open during the show.
cd /d "%~dp0"
rem set PORT=3000
rem Address your friends use if you share the game through a tunnel (Tailscale Funnel, ngrok ...):
rem set PUBLIC_URL=https://your-name.example.net
set GAME=%1
if "%GAME%"=="" set GAME=games\sample
node server.js %GAME%
pause
