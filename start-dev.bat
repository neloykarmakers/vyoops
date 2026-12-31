@echo off
title VyoOps Platform Dev Runner
echo ===================================================
echo               Starting VyoOps Platform
echo ===================================================
echo [1/2] Launching Backend FastAPI Core Hub (Port 8000)...
start "VyoOps Backend" cmd /k "cd /d %~dp0backend && set PYTHONPATH=.&& .venv\Scripts\python.exe -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload"

echo [2/2] Launching Frontend Next.js Web App (Port 3000)...
start "VyoOps Frontend" cmd /k "cd /d %~dp0frontend && npm.cmd run dev"

echo.
echo VyoOps Core Hub: http://localhost:8000/docs
echo VyoOps Web App:  http://localhost:3000
echo ===================================================
