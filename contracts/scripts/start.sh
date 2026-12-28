#!/bin/sh
set -e

OUT_DIR="${DEPLOYMENT_OUT_DIR:-/tmp/contracts}"
export HOME=/tmp
INTERNAL_PORT="${HARDHAT_INTERNAL_PORT:-8546}"
PUBLIC_PORT="${PORT:-80}"

mkdir -p "$OUT_DIR"

echo "Starting local Hardhat node on 127.0.0.1:${INTERNAL_PORT}..."
./node_modules/.bin/hardhat node --hostname 127.0.0.1 --port "$INTERNAL_PORT" &
NODE_PID=$!

# Wait until Hardhat JSON-RPC is ready
for i in $(seq 1 60); do
  if node -e "fetch('http://127.0.0.1:${INTERNAL_PORT}',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',method:'eth_blockNumber',params:[],id:1})}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"; then
    break
  fi
  sleep 0.5
done

echo "Deploying ComputeMeshRegistry contract..."
HARDHAT_RPC_URL="http://127.0.0.1:${INTERNAL_PORT}" DEPLOYMENT_OUT_DIR="$OUT_DIR" ./node_modules/.bin/hardhat run --no-compile scripts/deploy.js --network localhost

echo "Starting HTTP gateway on 0.0.0.0:${PUBLIC_PORT}..."
PORT="$PUBLIC_PORT" HARDHAT_INTERNAL_PORT="$INTERNAL_PORT" DEPLOYMENT_OUT_DIR="$OUT_DIR" node scripts/server.js &
PROXY_PID=$!

trap "kill $NODE_PID $PROXY_PID 2>/dev/null || true" INT TERM
wait $NODE_PID $PROXY_PID
