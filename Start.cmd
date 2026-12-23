@echo off
setlocal
set "BADGE_MODE=local"
cd /d "%~dp0"
chcp 65001 >nul
set "RUNTIME="
for /f "delims=" %%i in ('where node.exe 2^>nul') do if not defined RUNTIME set "RUNTIME=%%i"
if not defined RUNTIME for /f "delims=" %%i in ('powershell.exe -NoProfile -Command "Get-AppxPackage OpenAI.CodexPrimaryRuntime* | Sort-Object Version -Descending | ForEach-Object { Join-Path $_.InstallLocation 'dependencies/node/bin/node.exe' } | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1"') do set "RUNTIME=%%i"
if not defined RUNTIME (
  echo Node.js 24 LTS required
  pause
  exit /b 1
)
"%RUNTIME%" server.mjs --open
if errorlevel 1 pause

