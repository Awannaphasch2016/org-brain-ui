@echo off
rem WeWebPlus demo: double-click to play the Thai walkthrough, or run "run-demo.cmd en" for English.
setlocal
cd /d "%~dp0"
set "NODE_DIR=%USERPROFILE%\tools\node-v22.23.4-win-x64"
if exist "%NODE_DIR%\node.exe" set "PATH=%NODE_DIR%;%PATH%"
where node >nul 2>nul || (echo Node.js was not found. Install Node.js 22 and try again. & pause & exit /b 1)
if not exist node_modules\playwright (
  echo Installing dependencies...
  call npm install || (pause & exit /b 1)
  call npx playwright install chromium || (pause & exit /b 1)
)
node --no-warnings scripts\demo\ensure-server.mjs || (pause & exit /b 1)
node --no-warnings scripts\demo\run-demo.mjs %*
if errorlevel 1 pause
