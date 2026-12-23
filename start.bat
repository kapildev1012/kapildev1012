@echo off
rem Double-click this on Windows. Close the window to stop it.
cd /d "%~dp0"
where node >nul 2>nul || (echo This needs Node 22.13 or newer. Get it from https://nodejs.org & pause & exit /b 1)
node server\server.js --open
pause
