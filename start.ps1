# One-command start for Windows (PowerShell).
#   .\start.ps1
# Installs dependencies if missing, then starts the app at http://localhost:3000

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

if (-not (Test-Path "node_modules")) {
  Write-Host "Installing dependencies..." -ForegroundColor Yellow
  npm install
}

$missingData = @(
  "src\data\tables\production_plan.csv",
  "src\data\tables\purchase_orders.csv",
  "src\data\tables\inventory_snapshots.csv"
) | Where-Object { -not (Test-Path $_) }

if ($missingData.Count -gt 0) {
  Write-Host ""
  Write-Host "Destila data pack not found in src\data." -ForegroundColor Red
  Write-Host "Copy the CSVs from the assignment pack first:"
  Write-Host "  tables\*.csv  ->  src\data\tables\"
  Write-Host "  bonus\value_chain_inbox.csv  ->  src\data\bonus\"
  Write-Host "Then run .\start.ps1 again."
  exit 1
}

Write-Host "Starting Destila Plan Readiness at http://localhost:3000 ..." -ForegroundColor Green
Write-Host "(The SQLite database is created and seeded on first request.)"
npm run dev
