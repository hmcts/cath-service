import path from "node:path";
import { fileURLToPath } from "node:url";
import "./session.js"; // Session type augmentation
import "@hmcts/web-core"; // Import for Express type augmentation
import { fileUploadRoutes as adminFileUploadRoutes, moduleRoot as adminModuleRoot } from "@hmcts/admin-pages/config";
import { moduleRoot as adminCourtModuleRoot } from "@hmcts/administrative-court-daily-cause-list/config";
import { moduleRoot as authModuleRoot } from "@hmcts/auth/config";
import { moduleRoot as businessAndPropertyRollsModuleRoot } from "@hmcts/business-and-property-division-rolls-building-daily-cause-list/config";
import { moduleRoot as careStandardsTribunalModuleRoot } from "@hmcts/care-standards-tribunal-weekly-hearing-list/config";
import { moduleRoot as civilFamilyCauseListModuleRoot } from "@hmcts/civil-and-family-daily-cause-list/config";
import { moduleRoot as civilDailyCauseListModuleRoot } from "@hmcts/civil-daily-cause-list/config";
import { moduleRoot as copDailyCauseListModuleRoot } from "@hmcts/cop-daily-cause-list/config";
import { moduleRoot as civilAppealModuleRoot } from "@hmcts/court-of-appeal-civil-daily-cause-list/config";
import { moduleRoot as crownAdvanceListModuleRoot } from "@hmcts/crown-advanced-pdda-list/config";
import { moduleRoot as crownDailyListModuleRoot } from "@hmcts/crown-daily-list/config";
import { moduleRoot as crownFirmListModuleRoot } from "@hmcts/crown-firm-list/config";
import { moduleRoot as etDailyListModuleRoot } from "@hmcts/et-daily-list/config";
import { moduleRoot as etFortnightlyListModuleRoot } from "@hmcts/et-fortnightly-list/config";
import { moduleRoot as familyDailyCauseListModuleRoot } from "@hmcts/family-daily-cause-list/config";
import { moduleRoot as fttLrtModuleRoot } from "@hmcts/ftt-lands-registration-tribunal-weekly-hearing-list/config";
import { moduleRoot as fttRptModuleRoot } from "@hmcts/ftt-rpt-weekly-hearing-list/config";
import { moduleRoot as fttTaxChamberModuleRoot } from "@hmcts/ftt-tax-chamber-weekly-hearing-list/config";
import { moduleRoot as grcWeeklyHearingListModuleRoot } from "@hmcts/grc-weekly-hearing-list/config";
import { moduleRoot as iacDailyListModuleRoot } from "@hmcts/iac-daily-list/config";
import { moduleRoot as interimApplicationsModuleRoot } from "@hmcts/interim-applications-daily-cause-list/config";
import { moduleRoot as listTypesCommonModuleRoot } from "@hmcts/list-types-common/config";
import { apiRoutes as locationApiRoutes } from "@hmcts/location/config";
import { moduleRoot as londonAdminModuleRoot } from "@hmcts/london-administrative-court-daily-cause-list/config";
import { moduleRoot as magistratesAdultCourtListModuleRoot } from "@hmcts/magistrates-adult-court-list/config";
import { moduleRoot as magistratesPublicAdultCourtListModuleRoot } from "@hmcts/magistrates-public-adult-court-list/config";
import { moduleRoot as magistratesPublicListModuleRoot } from "@hmcts/magistrates-public-list/config";
import { moduleRoot as magistratesStandardListModuleRoot } from "@hmcts/magistrates-standard-list/config";
import { moduleRoot as migrationModuleRoot } from "@hmcts/migration/config";
import { moduleRoot as phtWeeklyHearingListModuleRoot } from "@hmcts/pht-weekly-hearing-list/config";
import {
  apiRoutes as publicPagesApiRoutes,
  fileUploadRoutes as publicPagesFileUploadRoutes,
  moduleRoot as publicPagesModuleRoot
} from "@hmcts/public-pages/config";
import { moduleRoot as rcjStandardModuleRoot } from "@hmcts/rcj-standard-daily-cause-list/config";
import { moduleRoot as siacPoacPaacModuleRoot } from "@hmcts/siac-poac-paac-weekly-hearing-list/config";
import { moduleRoot as sjpPressListModuleRoot } from "@hmcts/sjp-press-list/config";
import { moduleRoot as sjpPublicListModuleRoot } from "@hmcts/sjp-public-list/config";
import { moduleRoot as sscsDailyHearingListModuleRoot } from "@hmcts/sscs-daily-hearing-list/config";
import {
  fileUploadRoutes as systemAdminFileUploadRoutes,
  moduleRoot as systemAdminModuleRoot,
  pages as systemAdminPages
} from "@hmcts/system-admin-pages/config";
import { isTestSupportEnabled } from "@hmcts/test-support/config";
import { moduleRoot as utaacModuleRoot } from "@hmcts/upper-tribunal-administrative-appeals-chamber-daily-hearing-list/config";
import { moduleRoot as utlcModuleRoot } from "@hmcts/upper-tribunal-lands-chamber-daily-hearing-list/config";
import { moduleRoot as utccModuleRoot } from "@hmcts/upper-tribunal-tax-and-chancery-chamber-daily-hearing-list/config";
import { moduleRoot as utiacJrModuleRoot } from "@hmcts/utiac-jr-daily-hearing-list/config";
import { moduleRoot as utiacStatutoryAppealModuleRoot } from "@hmcts/utiac-statutory-appeal-daily-hearing-list/config";
import {
  configureCookieManager,
  configureGovuk,
  configureHelmet,
  configureNonce,
  createFileUploadMiddleware,
  deploymentHealthCheck,
  errorHandler,
  expressSessionRedis,
  listPagePaths,
  notFoundHandler
} from "@hmcts/web-core";
import { moduleRoot as webCoreModuleRoot } from "@hmcts/web-core/config";
import { moduleRoot as wpafccWeeklyHearingListModuleRoot } from "@hmcts/wpafcc-weekly-hearing-list/config";
import { getPropertiesVolumeSecrets, healthcheck, monitoringMiddleware } from "@hmcts-cft/cloud-native-platform";
import { createSimpleRouter } from "@hmcts-cft/simple-router";
import cookieParser from "cookie-parser";
import type { Express } from "express";
import express from "express";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isLocalDev = process.env.LOCAL_DEV === "true";
const helmValues = isLocalDev ? "values.dev.yaml" : "values.yaml";
const chartPath = path.join(__dirname, `../helm/${helmValues}`);

export async function createApp(): Promise<Express> {
  await getPropertiesVolumeSecrets({ chartPath, omit: localEnvOverrides(), vaultUriSuffix: process.env.VAULT_URI_SUFFIX });
  const { default: config } = await import("config");

  // Dynamic import to avoid eager initialization of @hmcts/auth (which loads `config` via b2c-config.ts)
  // before getPropertiesVolumeSecrets() has set env vars from Key Vault. If imported statically,
  // config caches stale default values for APPLICATION_INSIGHTS_CONNECTION_STRING and other KV secrets.
  const { authNavigationMiddleware, cftIdamHealthCheck, configurePassport, sessionTimeoutMiddleware } = await import("@hmcts/auth");
  // Dynamic for the same reason: @hmcts/redis loads `config` at module scope.
  const { createRedisClient } = await import("@hmcts/redis");

  const app = express();
  app.set("trust proxy", 1);

  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());
  app.get("/health", cftIdamHealthCheck());
  app.get("/health/deployment", deploymentHealthCheck());
  app.use(healthcheck());
  app.use(monitoringMiddleware(config.get("applicationInsights")));
  app.use(configureNonce());
  app.use(
    configureHelmet({
      cftIdamUrl: process.env.CFT_IDAM_URL,
      crimeIdamUrl: process.env.CRIME_IDAM_BASE_URL,
      b2cCustomDomain: process.env.B2C_CUSTOM_DOMAIN,
      b2cTenantName: process.env.B2C_TENANT_NAME
    })
  );
  app.use(
    "/assets",
    express.static(path.join(__dirname, "../dist/assets"), {
      setHeaders: (res) => {
        res.removeHeader("Content-Length");
      }
    })
  );
  // Session store client. The flag comes from this file's own config instance,
  // loaded after the Key Vault secrets.
  const redisClient = createRedisClient(process.env.REDIS_URL ?? config.get("redis.url"), config.get<boolean>("redis.managedIdentity"));
  await redisClient.connect();
  app.use(expressSessionRedis({ redisConnection: redisClient }));
  app.locals.redisClient = redisClient;

  // Initialize Passport for Azure AD authentication
  await configurePassport(app);

  const modulePaths = [
    __dirname,
    webCoreModuleRoot,
    adminModuleRoot,
    authModuleRoot,
    listTypesCommonModuleRoot,
    careStandardsTribunalModuleRoot,
    sscsDailyHearingListModuleRoot,
    siacPoacPaacModuleRoot,
    fttTaxChamberModuleRoot,
    fttLrtModuleRoot,
    fttRptModuleRoot,
    utccModuleRoot,
    utlcModuleRoot,
    utaacModuleRoot,
    civilFamilyCauseListModuleRoot,
    copDailyCauseListModuleRoot,
    civilDailyCauseListModuleRoot,
    familyDailyCauseListModuleRoot,
    etDailyListModuleRoot,
    etFortnightlyListModuleRoot,
    sjpPressListModuleRoot,
    sjpPublicListModuleRoot,
    rcjStandardModuleRoot,
    londonAdminModuleRoot,
    businessAndPropertyRollsModuleRoot,
    interimApplicationsModuleRoot,
    civilAppealModuleRoot,
    adminCourtModuleRoot,
    magistratesPublicAdultCourtListModuleRoot,
    magistratesPublicListModuleRoot,
    magistratesStandardListModuleRoot,
    magistratesAdultCourtListModuleRoot,
    crownDailyListModuleRoot,
    crownFirmListModuleRoot,
    crownAdvanceListModuleRoot,
    systemAdminModuleRoot,
    migrationModuleRoot,
    publicPagesModuleRoot,
    grcWeeklyHearingListModuleRoot,
    iacDailyListModuleRoot,
    wpafccWeeklyHearingListModuleRoot,
    utiacStatutoryAppealModuleRoot,
    utiacJrModuleRoot,
    phtWeeklyHearingListModuleRoot
  ];

  await configureGovuk(app, modulePaths, {
    nunjucksGlobals: {
      gtm: config.get("gtm"),
      dynatrace: config.get("dynatrace")
    },
    assetOptions: {
      distPath: path.join(__dirname, "../dist")
    },
    englishOnlyPaths: listPagePaths([`${__dirname}/pages/(admin)`, `${__dirname}/pages/(system-admin)`, systemAdminPages.path])
  });

  await configureCookieManager(app, {
    preferencesPath: "/cookie-preferences",
    policyPath: "/cookie-policy",
    categories: {
      essential: ["connect.sid"],
      analytics: ["_ga", "_gid"],
      performance: ["dtCookie", "dtSa", "rxVisitor", "rxvt"],
      preferences: ["language"]
    }
  });

  // Add authentication state to navigation (AFTER all other middleware is set up)
  app.use(authNavigationMiddleware());

  // Session timeout tracking for authenticated users
  app.use(sessionTimeoutMiddleware);

  // Dynamic import to avoid eager initialization of @hmcts/postgres-prisma before
  // getPropertiesVolumeSecrets() has set DATABASE_URL from the Key Vault mount.
  const { restorePendingSubscriptionsMiddleware } = await import("@hmcts/subscriptions");
  app.use(restorePendingSubscriptionsMiddleware());

  // Audit log middleware must be registered before the page router so it can intercept
  // all system admin and admin POST actions. Dynamic import for the same Key Vault reason.
  const { auditLogMiddleware } = await import("@hmcts/system-admin-pages");
  app.use(auditLogMiddleware());

  // File upload middleware must be registered before the page router so req.file is
  // available when route handlers process the request.
  for (const route of publicPagesFileUploadRoutes) {
    app.post(route, createFileUploadMiddleware("idProof"));
  }
  const fileUploadMiddleware = createFileUploadMiddleware();
  for (const route of systemAdminFileUploadRoutes) {
    app.post(route, fileUploadMiddleware);
  }
  for (const route of adminFileUploadRoutes) {
    app.post(route, fileUploadMiddleware);
  }

  // API routes served from the web app (location autocomplete, flat-file downloads, etc.)
  app.use(await createSimpleRouter(locationApiRoutes));
  app.use(await createSimpleRouter(publicPagesApiRoutes));

  // Sets the all-users communication banner messages for every page. Must run after
  // configureGovuk (which sets the locale) and before the page routers and error handlers.
  // Registered after the JSON and file-download routers, which never render a page.
  const { communicationBannerMiddleware } = await import("@hmcts/user-communication");
  app.use(communicationBannerMiddleware());

  // Register all pages from apps/web/src/pages (includes route groups and admin)
  app.use(await createSimpleRouter({ path: `${__dirname}/pages` }, systemAdminPages));

  // Enable test-support routes in non-production environments or when explicitly enabled
  if (isTestSupportEnabled()) {
    const { apiRoutes: testSupportRoutes, webRoutes: testSupportWebRoutes } = await import("@hmcts/test-support/config");
    app.use(express.json());
    app.use(await createSimpleRouter(testSupportRoutes));
    app.use(await createSimpleRouter(testSupportWebRoutes));
  }

  app.use(notFoundHandler());
  app.use(errorHandler());

  return app;
}

// Locally, a non-empty value from .env or the shell takes precedence over Key Vault.
function localEnvOverrides(): string[] {
  if (!isLocalDev) return [];
  return Object.entries(process.env)
    .filter(([, value]) => value !== undefined && value.trim() !== "")
    .map(([key]) => key);
}
