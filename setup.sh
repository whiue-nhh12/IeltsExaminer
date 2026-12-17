#!/usr/bin/env bash
set -euo pipefail

echo "=== IELTS Examiner Setup (macOS / Linux) ==="

command -v node >/dev/null 2>&1 || { echo "Node.js >= 20 is required."; exit 1; }
command -v python3 >/dev/null 2>&1 || { echo "Python >= 3.10 is required."; exit 1; }

if [ ! -f ".env" ]; then
  cp .env.example .env
  echo "[OK] Created .env from .env.example (remember to add GROQ_API_KEY)"
else
  echo "[OK] .env already exists"
fi

echo "Installing Node dependencies..."
npm install
npm run db:push
npm run db:seed

if [ ! -d "pronunciation-service/.venv" ]; then
  echo "Creating Python virtual environment..."
  python3 -m venv pronunciation-service/.venv
fi

PY="pronunciation-service/.venv/bin/python"
"$PY" -m pip install --upgrade pip

if command -v nvidia-smi >/dev/null 2>&1 && nvidia-smi >/dev/null 2>&1; then
  echo "NVIDIA GPU detected -> Installing PyTorch with CUDA 12.6..."
  "$PY" -m pip install torch --index-url https://download.pytorch.org/whl/cu126
elif [ "$(uname -s)" = "Darwin" ]; then
  echo "macOS detected -> Installing default PyTorch (MPS/CPU)..."
  "$PY" -m pip install torch
else
  echo "No NVIDIA GPU detected -> Installing CPU PyTorch..."
  "$PY" -m pip install torch --index-url https://download.pytorch.org/whl/cpu
fi

echo "Installing OpenPronounce & FastAPI..."
"$PY" -m pip install -r pronunciation-service/requirements.txt

echo ""
echo "=== Setup Complete! ==="
echo "1. Open .env and set your GROQ_API_KEY (from https://console.groq.com/keys)"
echo "2. Terminal 1: pronunciation-service/.venv/bin/python pronunciation-service/server.py"
echo "3. Terminal 2: npm run dev"
echo "4. Open http://localhost:3000"
