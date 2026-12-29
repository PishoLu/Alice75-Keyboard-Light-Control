@echo off
setlocal
cd /d "%~dp0"
title Alice75 Light Studio

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Node.js 20 or newer is required.
  echo Install it from https://nodejs.org/ then run this file again.
  echo.
  pause
  exit /b 1
)

node server.mjs %*
if errorlevel 1 (
  echo.
  echo The local server stopped unexpectedly.
  pause
)
endlocal
