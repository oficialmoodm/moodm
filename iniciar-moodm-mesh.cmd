@echo off
cd /d "%~dp0electron"
set MOODM_AUTH_URL=http://127.0.0.1:8788
set VITE_ACCOUNTS_URL=http://127.0.0.1:8788
npm run dev
pause
