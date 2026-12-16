@echo off
rem Opens the TV board in its own window that keeps animating even when another app (a video call) is in front.
rem Share THIS window in your call.   Usage: board.bat [games\sample] [port]
cd /d "%~dp0"
set GAME=%1
if "%GAME%"=="" set GAME=games\sample
set PORT=%2
if "%PORT%"=="" set PORT=3000
for /f %%k in ('node -e "process.stdout.write(require('./%GAME:\=/%/tokens.json').board)"') do set "KEY=%%k"
set URL=http://localhost:%PORT%/board?key=%KEY%^&autosound
set BROWSER=
for %%p in ("%ProgramFiles%\Google\Chrome\Application\chrome.exe" "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" "%LocalAppData%\Google\Chrome\Application\chrome.exe" "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe") do if exist %%p if not defined BROWSER set BROWSER=%%~p
if not defined BROWSER (
  echo Chrome or Edge not found, opening your default browser instead.
  start "" "%URL%"
  exit /b
)
start "" "%BROWSER%" --user-data-dir="%LOCALAPPDATA%\quiz-show-kit-board" --no-first-run --no-default-browser-check ^
  --disable-features=CalculateNativeWinOcclusion ^
  --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows ^
  --autoplay-policy=no-user-gesture-required ^
  --window-size=1920,1080 --app="%URL%"
