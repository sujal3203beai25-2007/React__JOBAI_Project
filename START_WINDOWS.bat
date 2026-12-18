@echo off
setlocal
cd /d "%~dp0"
if not exist .env copy .env.example .env
if not exist node_modules (
  echo Installing project dependencies...
  call npm install || exit /b 1
)
echo Starting JobAI 2.2. Configure MySQL in .env before continuing.
call npm run dev
