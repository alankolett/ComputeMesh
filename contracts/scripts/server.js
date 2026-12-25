const fs = require("fs");
const http = require("http");
const path = require("path");

const LISTEN_PORT = Number(process.env.PORT || 80);
const HARDHAT_HOST = "127.0.0.1";
const HARDHAT_PORT = Number(process.env.HARDHAT_INTERNAL_PORT || 8546);
const DEPLOYMENT_PATH = path.join(
  process.env.DEPLOYMENT_OUT_DIR || "/shared/contracts",
  "deployment.json"
);

const server = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];

  if (req.method === "GET" && urlPath === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        status: "ok",
        service: "contracts",
        deploymentReady: fs.existsSync(DEPLOYMENT_PATH),
      })
    );
    return;
  }

  if (req.method === "GET" && urlPath === "/deployment.json") {
    if (!fs.existsSync(DEPLOYMENT_PATH)) {
      res.writeHead(503, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "Contract deployment artifact not ready" }));
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    fs.createReadStream(DEPLOYMENT_PATH).pipe(res);
    return;
  }

  // Proxy JSON-RPC requests to the local Hardhat node.
  const proxyReq = http.request(
    {
      hostname: HARDHAT_HOST,
      port: HARDHAT_PORT,
      path: req.url,
      method: req.method,
      headers: { ...req.headers, host: `${HARDHAT_HOST}:${HARDHAT_PORT}` },
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res);
    }
  );

  proxyReq.on("error", (err) => {
    res.writeHead(502, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "Hardhat RPC node unavailable", detail: err.message }));
  });

  req.pipe(proxyReq);
});

server.listen(LISTEN_PORT, "0.0.0.0", () => {
  console.log(
    `Contracts HTTP gateway listening on 0.0.0.0:${LISTEN_PORT} -> Hardhat ${HARDHAT_HOST}:${HARDHAT_PORT}`
  );
});
