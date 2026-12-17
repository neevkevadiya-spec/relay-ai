@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js from https://nodejs.org and then run this file again.
  pause
  exit /b
)
if not exist .env (
  copy .env.example .env >nul
  echo Notepad will open. Paste your Gemini key after GEMINI_API_KEY= then save and close it.
  notepad .env
)
if not exist node_modules call npm install
start "" /b cmd /c "timeout /t 3 >nul & start http://localhost:3000"
call npm start
echo.
echo The app stopped. Read the message above.
pause
