@echo off
setlocal EnableExtensions
chcp 65001 >nul

title MWT3 - M7 Mobile LAN Test Server

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js was not found in PATH. Please install Node.js first.
  pause
  exit /b 1
)

cd /d "%~dp0"
node "%~dp0swf2es-web\scripts\serve-lan.mjs" %*
if errorlevel 1 (
  echo.
  echo [ERROR] Server exited abnormally. See the messages above.
  pause
  exit /b 1
)
pause
exit /b 0
