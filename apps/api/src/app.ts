import path from "node:path";
import { fileURLToPath } from "node:url";
import { isTestSupportEnabled } from "@hmcts/test-support/config";
import { getPropertiesVolumeSecrets, healthcheck, monitoringMiddleware } from "@hmcts-cft/cloud-native-platform";
import { createSimpleRouter } from "@hmcts-cft/simple-router";
import compression from "compression";
import cors from "cors";
import type { Express } from "express";
import express from "express";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isLocalDev = process.env.LOCAL_DEV === "true";
const helmValues = isLocalDev ? "values.dev.yaml" : "values.yaml";
const chartPath = path.join(__dirname, `../helm/${helmValues}`);

export async function createApp(): Promise<Express> {
  await getPropertiesVolumeSecrets({ chartPath, omit: ["DATABASE_URL", ...localEnvOverrides()] });

  const { default: config } = await import("config");

  const app = express();

  app.use(healthcheck());
  app.use(monitoringMiddleware(config.get("applicationInsights")));

  app.use(compression());
  app.use(
    cors({
      origin: process.env.CORS_ORIGIN?.split(",") || ["https://localhost:8080"],
      credentials: true
    })
  );

  // No global body parser: routes that accept bodies parse them after authentication,
  // so unauthenticated callers cannot make the pod buffer large payloads.
  const routeMounts = [{ path: `${__dirname}/routes` }];

  // Register public-pages API routes (flat-file download)
  const { apiRoutes: publicPagesRoutes } = await import("@hmcts/public-pages/config");
  routeMounts.push(publicPagesRoutes);

  // Enable test-support routes in non-production environments or when explicitly enabled
  // ENABLE_TEST_SUPPORT=true allows preview/staging deployments to run E2E tests
  if (isTestSupportEnabled()) {
    const { apiRoutes: testSupportRoutes } = await import("@hmcts/test-support/config");
    routeMounts.push(testSupportRoutes);
    app.use("/test-support", express.json({ limit: "100mb" }), express.urlencoded({ extended: true, limit: "100mb" }));
  }

  app.use(await createSimpleRouter(...routeMounts));

  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error(err.stack);
    res.status(500).json({ error: "Internal server error" });
  });

  return app;
}

// Locally, a non-empty value from .env or the shell takes precedence over Key Vault.
function localEnvOverrides(): string[] {
  if (!isLocalDev) return [];
  return Object.entries(process.env)
    .filter(([, value]) => value !== undefined && value.trim() !== "")
    .map(([key]) => key);
}
