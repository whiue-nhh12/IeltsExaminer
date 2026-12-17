$ErrorActionPreference = "Stop"

Write-Host "=== IELTS Examiner Setup (Windows) ===" -ForegroundColor Cyan

# 1. Check Node.js & Python
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw "Node.js >= 20 is required. Download from https://nodejs.org/"
}
if (-not (Get-Command python -ErrorAction SilentlyContinue)) {
  throw "Python >= 3.10 is required. Download from https://www.python.org/"
}

# 2. Prepare .env
if (-not (Test-Path ".env")) {
  Copy-Item ".env.example" ".env"
  Write-Host "[OK] Created .env from .env.example (remember to add GROQ_API_KEY)" -ForegroundColor Green
} else {
  Write-Host "[OK] .env already exists" -ForegroundColor Yellow
}

# 3. Install Node dependencies & initialize SQLite DB
Write-Host "Installing Node dependencies..." -ForegroundColor Cyan
npm install
npm run db:push
npm run db:seed

# 4. Create Python venv for OpenPronounce
if (-not (Test-Path "pronunciation-service\.venv")) {
  Write-Host "Creating Python virtual environment..." -ForegroundColor Cyan
  python -m venv pronunciation-service\.venv
}

$py = "pronunciation-service\.venv\Scripts\python.exe"
& $py -m pip install --upgrade pip

# Detect NVIDIA GPU for CUDA vs CPU PyTorch
$hasNvidia = $false
if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) {
  try {
    nvidia-smi | Out-Null
    if ($LASTEXITCODE -eq 0) { $hasNvidia = $true }
  } catch {}
}

if ($hasNvidia) {
  Write-Host "NVIDIA GPU detected -> Installing PyTorch with CUDA 12.6..." -ForegroundColor Green
  & $py -m pip install torch --index-url https://download.pytorch.org/whl/cu126
} else {
  Write-Host "No NVIDIA GPU detected -> Installing CPU PyTorch..." -ForegroundColor Yellow
  & $py -m pip install torch --index-url https://download.pytorch.org/whl/cpu
}

Write-Host "Installing OpenPronounce & FastAPI..." -ForegroundColor Cyan
& $py -m pip install -r pronunciation-service\requirements.txt

Write-Host ""
Write-Host "=== Setup Complete! ===" -ForegroundColor Green
Write-Host "1. Open .env and set your GROQ_API_KEY (from https://console.groq.com/keys)"
Write-Host "2. Terminal 1: npm run pronunciation"
Write-Host "3. Terminal 2: npm run dev"
Write-Host "4. Open http://localhost:3000"
