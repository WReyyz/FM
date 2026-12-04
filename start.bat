@echo off
setlocal
cd /d "%~dp0backend"

where node >nul 2>&1
if errorlevel 1 (
  if exist "C:\Program Files\nodejs\node.exe" (
    set "PATH=C:\Program Files\nodejs;%PATH%"
  ) else (
    echo [ERROR] Node.js not found. Please install Node.js first.
    pause
    exit /b 1
  )
)

if not exist ".env" (
  copy ".env.example" ".env" >nul
  echo Created backend\.env from .env.example.
)

if not exist "node_modules" (
  echo Installing dependencies...
  call npm.cmd install
  if errorlevel 1 (
    echo [ERROR] npm install failed.
    pause
    exit /b 1
  )
)

echo Running database migrations...
node src\db\migrate.js
if errorlevel 1 (
  echo [ERROR] Migration failed. Make sure Laragon MySQL is running on port 3306.
  pause
  exit /b 1
)

echo Starting Facility Management server at http://localhost:3000 ...
node src\server.js
if errorlevel 1 (
  echo [ERROR] Server stopped with an error.
  pause
  exit /b 1
)