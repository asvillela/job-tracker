#!/usr/bin/env bash
set -e

ROOT="$(cd "$(dirname "$0")" && pwd)"

echo "→ Installing backend dependencies..."
pip3 install -r "$ROOT/backend/requirements.txt" -q

echo "→ Starting backend (port 8000)..."
cd "$ROOT/backend"
python3 -m uvicorn main:app --reload --port 8000 &
BACKEND_PID=$!

echo "→ Starting frontend (port 5173)..."
cd "$ROOT/frontend"
npm run dev &
FRONTEND_PID=$!

# Clean up both processes on exit
trap "kill $BACKEND_PID $FRONTEND_PID 2>/dev/null" EXIT INT TERM

echo ""
echo "✓ App running at http://localhost:5173"
echo "  Press Ctrl+C to stop."
echo ""

wait
