#!/bin/sh
set -e

mkdir -p /shared/contracts

echo "Starting local Hardhat node on 0.0.0.0:8545..."
npx hardhat node --hostname 0.0.0.0 --port 8545 &
NODE_PID=$!

# Wait until JSON-RPC is ready
for i in $(seq 1 60); do
  if node -e "fetch('http://127.0.0.1:8545',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',method:'eth_blockNumber',params:[],id:1})}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"; then
    break
  fi
  sleep 0.5
done

echo "Deploying ComputeMeshRegistry contract..."
DEPLOYMENT_OUT_DIR=/shared/contracts npx hardhat run scripts/deploy.js --network localhost

wait $NODE_PID
