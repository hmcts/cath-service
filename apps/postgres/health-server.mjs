import http from "node:http";
import httpProxy from "http-proxy";

// Prisma Studio is an unauthenticated read/write UI. Only an exact "true" turns it on, so anything else fails closed
const isStudioEnabled = process.env.ENABLE_PRISMA_STUDIO === "true";

const proxy = isStudioEnabled ? createStudioProxy() : null;

const server = http.createServer((req, res) => {
  if (req.url === "/health/liveness" || req.url === "/health/readiness") {
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end("OK");
  } else if (proxy) {
    proxy.web(req, res);
  } else {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not Found");
  }
});

server.listen(5555, "0.0.0.0", () => {
  const target = isStudioEnabled ? "forwarding to Prisma Studio on 5556" : "health checks only (Prisma Studio disabled)";
  console.log(`Health server listening on port 5555, ${target}.`);
});

function createStudioProxy() {
  const studioProxy = httpProxy.createProxyServer({ target: "http://localhost:5556" });

  // Without this, a failed proxy attempt emits an unhandled 'error' event and crashes the process
  studioProxy.on("error", (_err, _req, res) => {
    res.writeHead(502, { "Content-Type": "text/plain" });
    res.end("Prisma Studio unavailable");
  });

  return studioProxy;
}
