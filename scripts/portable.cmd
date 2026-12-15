@echo off
setlocal DisableDelayedExpansion
title TsubuNova
if not exist "%~dp0runtime\node.exe" goto missing
if not exist "%~dp0app\server.mjs" goto missing
cd /d "%~dp0app" || goto missing
set "open=--open"
if defined TSUBUNOVA_NO_OPEN set "open="
"..\runtime\node.exe" "server.mjs" %open%
if errorlevel 1 goto failed
exit /b 0

:missing
echo Extract the entire TsubuNova ZIP before running this file.
:failed
pause
exit /b 1
