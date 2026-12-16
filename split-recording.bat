@echo off
rem Splits the newest OBS recording (game board on the left, video-call cams on the right, 3840x1080)
rem into two synced 1920x1080 MP4s: <name> BOARD.mp4 and <name> CAMS.mp4 (all audio tracks kept).
rem Usage: split-recording.bat [folder with the recording, default: recordings]
cd /d "%~dp0"
set "DIR=%~1"
if "%DIR%"=="" set "DIR=recordings"
cd /d "%DIR%" || (echo Folder "%DIR%" not found. & pause & exit /b 1)
set "IN="
for /f "delims=" %%f in ('dir /b /o-d *.mp4 2^>nul ^| findstr /v /i /c:" BOARD" /c:" CAMS"') do if not defined IN set "IN=%%f"
if not defined IN for /f "delims=" %%f in ('dir /b /o-d *.mkv 2^>nul') do if not defined IN set "IN=%%f"
if not defined IN (echo No recording found in "%cd%". & pause & exit /b 1)
for %%f in ("%IN%") do set "BASE=%%~nf"
echo Splitting "%IN%" ...
call :split "-c:v h264_nvenc -preset p5 -cq 20" && goto ok
echo NVIDIA encoder not available here, trying Intel QuickSync...
call :split "-c:v h264_qsv -global_quality 20" && goto ok
echo Using the CPU (slower)...
call :split "-c:v libx264 -preset veryfast -crf 18" && goto ok
echo FAILED. & pause & exit /b 1
:ok
echo.
echo Done: "%BASE% BOARD.mp4" and "%BASE% CAMS.mp4" in %cd%
pause
exit /b 0

:split
ffmpeg -y -hide_banner -loglevel error -stats -i "%IN%" ^
  -filter_complex "[0:v]split=2[a][b];[a]crop=1920:1080:0:0[board];[b]crop=1920:1080:1920:0[cams]" ^
  -map "[board]" -map 0:a %~1 -c:a copy "%BASE% BOARD.mp4" ^
  -map "[cams]"  -map 0:a %~1 -c:a copy "%BASE% CAMS.mp4"
exit /b %errorlevel%
