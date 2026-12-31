# VyoOps Development Server Launcher
Write-Host "===================================================" -ForegroundColor Cyan
Write-Host "             Starting VyoOps Web Platform          " -ForegroundColor Cyan
Write-Host "===================================================" -ForegroundColor Cyan

$root = $PSScriptRoot

# Start Backend
Write-Host "[1/2] Starting Backend FastAPI Core Hub (Port 8000)..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\backend'; `$env:PYTHONPATH='.'; .\.venv\Scripts\python.exe -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload"

# Start Frontend
Write-Host "[2/2] Starting Frontend Next.js Web App (Port 3000)..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\frontend'; npm.cmd run dev"

Write-Host ""
Write-Host "Backend API:  http://localhost:8000/docs" -ForegroundColor Yellow
Write-Host "Frontend App: http://localhost:3000" -ForegroundColor Yellow
Write-Host "===================================================" -ForegroundColor Cyan
