import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { pathToFileURL } from "node:url";

const DEFAULT_PORT = 8090;
// About what Courtel took to answer the incumbent, so pushes hold CaTH's connections for a realistic time
const DEFAULT_DELAY_MS = 100;

// Stands in for Courtel during a perf run: drains the body, waits, then returns 200.
// CaTH reaches it through COURTEL_API_URL, which on perftest is the Key Vault secret auto-pip-perftest-courtel-api.
export function createCourtelStub(delayMs: number): Server {
  return createServer((req: IncomingMessage, res: ServerResponse) => {
    req.resume();
    req.on("end", () => {
      setTimeout(() => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ received: true }));
      }, delayMs);
    });
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const port = Number(process.env.PORT ?? DEFAULT_PORT);
  const delayMs = Number(process.env.STUB_DELAY_MS ?? DEFAULT_DELAY_MS);
  createCourtelStub(delayMs).listen(port, () => {
    console.log(`Courtel stub listening on port ${port}, responding 200 after ${delayMs}ms`);
  });
}
