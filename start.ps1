# RouteSense AI — One-Click Launcher (Windows PowerShell)
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$python = "C:\Users\wincy\AppData\Local\Programs\Python\Python314\python.exe"
if (-not (Test-Path $python)) { $python = "python" }

Write-Host "Starting RouteSense AI services..." -ForegroundColor Cyan

Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\ml-service'; & '$python' app.py" -WindowStyle Normal
Start-Sleep -Seconds 2
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\backend'; npm.cmd start" -WindowStyle Normal
Start-Sleep -Seconds 2
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\frontend'; npm.cmd run dev" -WindowStyle Normal

Write-Host ""
Write-Host "All services launched!" -ForegroundColor Green
Write-Host "  ML Service : http://127.0.0.1:8000/health"
Write-Host "  Backend API: http://127.0.0.1:5000/api/health"
Write-Host "  Frontend UI: http://localhost:5173"
