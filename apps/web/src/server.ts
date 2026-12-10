import fs from "node:fs";
import type http from "node:http";
import https from "node:https";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registerGracefulShutdown, trackBackgroundTask } from "@hmcts/web-core";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const { createApp } = await import("./app.js");

const PORT = process.env.PORT || 8080;
const IS_PRODUCTION = process.env.NODE_ENV === "production";

async function startServer() {
  const app = await createApp();

  // Reference data is seeded exclusively by the postgres deploy pod (apps/postgres/start.sh),
  // which applies idempotent ON CONFLICT SQL generated from the TypeScript source of truth.
  // The web app must not seed on startup: web autoscales, so concurrent seeders raced on
  // Prisma's non-atomic upsert and crashed with UniqueConstraintViolation.

  // Check if we should use HTTPS (local development with certificates)
  const certsDir = path.join(__dirname, "..", "certs");
  const certPath = path.join(certsDir, "localhost.pem");
  const keyPath = path.join(certsDir, "localhost-key.pem");

  const shouldUseHttps = !IS_PRODUCTION && fs.existsSync(certPath) && fs.existsSync(keyPath);

  let server: http.Server | https.Server;

  if (shouldUseHttps) {
    // Use HTTPS for local development
    const httpsOptions = {
      key: fs.readFileSync(keyPath),
      cert: fs.readFileSync(certPath)
    };

    server = https.createServer(httpsOptions, app);
    server.listen(PORT, () => {
      console.log(`🔒 Web server running on https://localhost:${PORT}`);
    });
  } else {
    // Use HTTP for production (SSL termination at ingress)
    server = app.listen(PORT, () => {
      console.log(`🌐 Web server running on http://localhost:${PORT}`);
    });
  }

  return server;
}

const server = await startServer();

// Imported after createApp, which loads DATABASE_URL from Key Vault before @hmcts/postgres-prisma is initialised
const { stopActiveMigrationRuns } = await import("@hmcts/migration");

// Registered before registerGracefulShutdown, so the stop is a tracked task by the time the shutdown drains them: a
// running OG CaTH migration finishes its current user, marks its run interrupted and releases its lock, so the next
// pod can start a new run straight away
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => trackBackgroundTask(stopActiveMigrationRuns(), "stop OG CaTH migration runs"));
}

registerGracefulShutdown(server);
