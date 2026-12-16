@echo off
chcp 65001 >nul
title Edit preview
rem Starts the edit preview (see edit/README.md). Keep this window open while you edit; close it to stop.
cd /d "%~dp0"
set PORT=8765
curl -s -o nul -m 2 http://127.0.0.1:%PORT%/data/show-config.json
if %errorlevel%==0 (
  echo Preview is already running - opening it.
  start "" "http://localhost:%PORT%"
  timeout /t 3 >nul
  exit /b
)
where python >nul 2>nul || (echo Python not found. & pause & exit /b)
echo Starting the edit preview on http://localhost:%PORT%
start "" cmd /c "timeout /t 2 >nul & start "" http://localhost:%PORT%"
python edit\preview_server.py
echo.
echo The preview stopped.
pause
