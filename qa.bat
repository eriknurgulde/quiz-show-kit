@echo off
rem Board QA on a throwaway copy of a game: qa.bat [games\sample]
cd /d "%~dp0"
set GAME=%1
if "%GAME%"=="" set GAME=games\sample
node scripts\qa.mjs %GAME%
pause
