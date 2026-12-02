# Architecture Overview

Note that this is an example architecture document for the CaTH service. It should be adapted to fit the specific architecture of your project.

## Executive Summary

The HMCTS Express Monorepo Template is a production-ready, cloud-native application platform designed to deliver accessible, secure, and scalable UK government digital services. Built on Express.js 5.x with TypeScript, it implements the GOV.UK Design System and provides comprehensive tooling for building HMCTS (HM Courts & Tribunals Service) applications.

## System Architecture

### High-Level Architecture

```
┌──────────────────────────────────────────────────────────────────┐
│                         Client Layer                             │
│                    (Browser / Mobile Device)                     │
└─────────────────────────────┬────────────────────────────────────┘
                              │ HTTPS
┌─────────────────────────────┴────────────────────────────────────┐
│                      Application Layer                           │
│  ┌─────────────────────────────────────────────────────────┐     │
│  │         Web Frontend (@hmcts/web)                       │     │
│  │  - Express 5.x + Nunjucks                               │     │
│  │  - GOV.UK Design System                                 │     │
│  │  - Port: 8080                                           │     │
│  └──────────────────────────┬──────────────────────────────┘     │
│                             │                                    │
│  ┌──────────────────────────┴──────────────────────────────┐     │
│  │         REST API (@hmcts/api)                           │     │
│  │  - Express 5.x                                          │     │
│  │  - JSON API                                             │     │
│  │  - Port: 3001                                           │     │
│  └─────────────────────────────────────────────────────────┘     │
└─────────────────────────────┬───────────────────────────────────┘
                              │
┌─────────────────────────────┴────────────────────────────────────┐
│                         Data Layer                               │
│    ┌────────────────────┐           ┌─────────────────────┐      │
│    │  PostgreSQL        │           │     Redis           │      │
│    │  - Port: 5433      │           │  - Port: 6380       │      │
│    │  - Prisma ORM      │           │  - Session Store    │      │
│    └────────────────────┘           └─────────────────────┘      │
└──────────────────────────────────────────────────────────────────┘
```

## Monorepo Structure

The project uses Yarn Workspaces with Turborepo for efficient monorepo management:

```
cath-service/
├── apps/                       # Deployable applications
│   ├── api/                    # REST API service
│   │   └── src/routes/         # API routes
│   ├── web/                    # Web frontend application
│   │   └── src/
│   │       └── pages/          # All page controllers and templates
│   │           ├── (auth)/     # Route group (no URL prefix)
│   │           ├── (core)/     # Route group (no URL prefix)
│   │           ├── (list-types)/ # Route group (no URL prefix)
│   │           ├── (public)/   # Route group (no URL prefix)
│   │           ├── (verified)/ # Route group (no URL prefix)
│   │           ├── admin/      # Regular dir (/admin/* URLs)
│   │           └── system-admin/ # Regular dir (/system-admin/* URLs)
│   └── postgres/               # Database migrations
├── libs/                       # Reusable packages
│   └── [feature-modules]/      # Feature modules (business logic)
│       └── src/
│           ├── index.ts        # Business logic + content exports
│           ├── config.ts       # Module configuration (moduleRoot, assets)
│           ├── [page-name]/    # Page content (cy.ts, en.ts)
│           ├── locales/        # Shared translations
│           ├── views/          # Shared templates
│           └── assets/         # Module assets
├── e2e-tests/                  # Playwright E2E tests
└── docs/                       # Documentation
```

### Page Architecture

The application uses a **separation of concerns** architecture:

1. **Controllers and Templates** (`apps/web/src/pages/`):
   - Page controllers (index.ts) handle HTTP requests/responses
   - Nunjucks templates (index.njk) define page structure
   - Unit tests (index.test.ts) test controller logic
   - Auto-discovered and registered by Simple Router

2. **Content and Business Logic** (`libs/*/src/`):
   - Welsh (cy.ts) and English (en.ts) content files
   - Business logic, services, and data access
   - Exported from lib's index.ts for use in apps

3. **Route Groups**:
   - Directories with parentheses `(auth)` organize pages without URL prefixes
   - Example: `apps/web/src/pages/(auth)/login/` → `/login` (not `/auth/login`)
   - Regular directories create URL prefixes: `apps/web/src/pages/admin/dashboard/` → `/admin/dashboard`

4. **Module Registration**:
   - Pages are auto-discovered from `apps/web/src/pages/` directory
   - Single `createSimpleRouter({ path: './pages' })` handles all routes
   - Libs provide moduleRoot for Nunjucks template path registration
   - Lib assets are registered in Vite config for bundling

## Core Components

### 1. Web Frontend (`apps/web`)

**Purpose**: User-facing web application with GOV.UK Design System

**Key Technologies**:
- Express 5.x server
- Nunjucks templating engine
- GOV.UK Frontend 5.11.2
- Vite for asset bundling
- SCSS for styling
- Redis for session management

**Features**:
- Server-side rendering
- Internationalization (English & Welsh)
- WCAG 2.1 AA accessibility compliance
- Content Security Policy (CSP) with nonces
- Cookie consent management
- Progressive enhancement

**Architecture Decisions**:
- File-based routing using Simple Router with route groups
- Pages (controllers & templates) live in apps, not libs
- Content (cy.ts/en.ts) stays in libs and is imported by controllers
- Business logic in libs, presentation logic in apps
- Route groups using parentheses for organization without URL prefixes
- Single router registration handles all app pages

### 2. REST API (`apps/api`)

**Purpose**: Backend API service for data operations.

**Key Technologies**:
- Express 5.x
- TypeScript with strict mode
- Prisma ORM for database access
- CORS support

**Features**:
- RESTful endpoints
- File-based routing
- Compression middleware
- Health check endpoints
- Error handling

**API Structure**:
```
/api/
├── users/          # User management
├── users/[id]      # Dynamic routing
└── [resource]/     # Additional resources
```

### 3. Database Layer (`libs/postgres-prisma`)

**Purpose**: Data persistence and schema management

**Database Schema** (centralized in `libs/postgres-prisma/prisma/schema/`):
- One `.prisma` file per domain (e.g., `location.prisma`, `subscription.prisma`, `audit-log.prisma`)
- All schemas automatically merged by Prisma

**Key Features**:
- Prisma ORM with type-safe queries
- Snake_case database naming convention
- CamelCase TypeScript interface mapping
- Automatic migrations (managed via `apps/postgres`)
- Database connection pooling

### 4. Session Store (Redis)

**Purpose**: Web sessions, plus short-lived keys for rate limiting, manual uploads and pending subscriptions. Every key has a TTL.

**Deployed (aat, demo, perftest, prod)**: Azure Managed Redis (#697), `cath-managed-redis-<env>`, provisioned in `infrastructure/redis.tf`.
- TLS only, on port 10000, through a private endpoint. Public access is disabled.
- `EnterpriseCluster` clustering, so the single-endpoint client works without cluster redirects. Database 0 only.
- `VolatileLRU` eviction, with no persistence.
- Access keys are disabled. The only way in is Entra ID through the Data Owner access policy held by `cath-<env>-mi`.

**Client**: `createRedisClient(url, managedIdentity)` in `@hmcts/redis`, used for the web session store and by `getRedisClient()`. It pings every 5 minutes to keep idle connections open.
- Deployed environments and previews set `REDIS_MI=true` and map Key Vault `managed-redis-entra-url` (`rediss://<host>:10000`, no credentials) to `REDIS_URL`. The client authenticates as the pod's workload identity, `cath-<env>-mi`, whose client ID the AKS workload identity webhook injects as `AZURE_CLIENT_ID`. The URL must be `rediss://`, and any credentials in it are ignored.
- `REDIS_MI` unset or `false` uses whatever credentials are in `REDIS_URL`. That is only for local development, because deployed instances no longer accept keys.

**Local**: docker `redis:8-alpine` on `redis://localhost:6380` with no auth and no `REDIS_MI`, so no Azure login is needed.

### 5. Blob Storage authentication

**Purpose**: Uploaded list files, generated PDFs and artefacts are stored in the `cathsa<env>` storage account through `@hmcts/azure-blob` (#1510).

**Credential order**: `createBlobServiceClient` in `libs/azure-blob/src/blob-client.ts` uses the first of these that is set:
1. `AZURE_STORAGE_CONNECTION_STRING`: the connection string.
2. `AZURE_STORAGE_ACCOUNT_KEY` with `AZURE_STORAGE_ACCOUNT_NAME`: a shared-key credential.
3. `AZURE_STORAGE_ACCOUNT_NAME` alone: `DefaultAzureCredential` (managed identity). The credential is built once per process, so its token cache is reused across blob calls.

Without a connection string or an account name, the client throws. The selected mode (`connection-string`, `shared-key` or `managed-identity`) is logged once per process as `[AzureBlob] Blob Storage auth mode: <mode>`, with no secret values.

**Deployed (aat, demo, perftest, prod) and previews**: web and api mount only Key Vault `storageaccount-name` as `AZURE_STORAGE_ACCOUNT_NAME`, so the client uses managed identity. It authenticates as the pod's workload identity, `cath-<env>-mi`, whose client ID the AKS workload identity webhook injects as `AZURE_CLIENT_ID`. Previews use the aat identity against `cathsaaat`. `infrastructure/storage.tf` grants the identity **Storage Blob Data Contributor** on the account. `MANAGED_IDENTITY_CLIENT_ID` is optional and only needed to choose a different user-assigned identity. An empty value is treated as unset. Because no key is mounted, a token failure surfaces as an error rather than falling back to a key.

**Local and CI**: the Azurite connection string (`apps/web/.env.example`, and `UseDevelopmentStorage=true` in `.github/workflows/nightly.yml`), so no Azure login is needed.

**Shared keys stay enabled on purpose**: shared-key access is still on for `cathsa<env>`, and the `storageaccount-connection-string` Key Vault secret is kept as a fallback. Rolling back is a Helm-only change: restore the `storageaccount-connection-string` → `AZURE_STORAGE_CONNECTION_STRING` mapping in `apps/web/helm/values.yaml`, `apps/api/helm/values.yaml` and the preview template.

## Shared Libraries

### Cloud Native Platform (`@hmcts-cft/cloud-native-platform`)

**Purpose**: Azure cloud integration and monitoring

**Features**:
- **Properties Volume**: Kubernetes ConfigMap/Secret mounting
- **Azure Key Vault**: Secret management integration
- **Application Insights**: Telemetry and monitoring
- **Health Checks**: Kubernetes readiness/liveness probes

#### Azure Key Vault Integration

The platform provides seamless Azure Key Vault integration for secure secrets management across environments:

**Configuration Flow**:
1. **Helm Chart Definition** (`apps/web/helm/values.yaml`):
   ```yaml
   keyVaults:
     cath:
       secrets:
         - name: sso-client-id
           alias: SSO_CLIENT_ID
   ```

2. **Automatic Loading** (`libs/cloud-native-platform/src/properties-volume/azure-vault.ts`):
   - Uses `@azure/identity` with `DefaultAzureCredential` for authentication
   - Uses `@azure/keyvault-secrets` `SecretClient` to fetch secrets
   - Reads Helm chart to determine which secrets to load
   - Merges secrets into application config

3. **Application Initialization**:
   ```typescript
   // apps/web/src/app.ts
   const helmValues = process.env.LOCAL_DEV === "true" ? "values.dev.yaml" : "values.yaml";
   const chartPath = path.join(__dirname, `../helm/${helmValues}`);

   await getPropertiesVolumeSecrets({ chartPath, vaultUriSuffix: process.env.VAULT_URI_SUFFIX });
   ```

**Environment-Specific Behavior**:
- **Local Development**: `LOCAL_DEV=true` reads `values.dev.yaml` and fetches its secrets from Key Vault using your `az login` identity; anything else comes from the root `.env` via `process.env`
- **CI/Testing**: Can optionally connect to Key Vault with Azure credentials
- **Production (Kubernetes)**: Secrets mounted as files in `/mnt/secrets` by Helm chart
- **Non-Production with chartPath**: Uses Azure credentials to fetch secrets directly from Key Vault

**Key Vault Naming Convention**:

The vault URI is built from the `keyVaults` key in the Helm values plus `VAULT_URI_SUFFIX`:
```
https://<keyVaults key>-<VAULT_URI_SUFFIX>.vault.azure.net/
```
The key is `cath`, so `VAULT_URI_SUFFIX=aat` resolves to the `cath-aat` application vault. This
replaced the SDS-era `pip-ss-kv-{environment}` naming in the CNP migration; those vaults no
longer exist.

E2E test-account credentials live in a **separate** vault, `cath-bootstrap-aat`, so they are
never mounted into running pods. It is read by `e2e-tests/run-with-credentials.js` locally and
by `.github/workflows/job.e2e-test.yml` and `nightly.yml` in CI. See
`infrastructure/keyvault-bootstrap.tf`.

**Implementation**:
```typescript
// Automatic configuration loading
await getPropertiesVolumeSecrets({ chartPath, vaultUriSuffix: process.env.VAULT_URI_SUFFIX });

// Health check endpoints
app.use(healthcheck()); // /health, /health/readiness, /health/liveness
```

**Configuration Priority** (highest to lowest):
1. `process.env` - Direct environment variables (local dev)
2. Config object - Populated from Key Vault or mounted volumes
3. Default values - Defined in `apps/web/config/default.json`

### Express GOV.UK Starter (`libs/express-govuk-starter`)

**Purpose**: GOV.UK Design System integration

**Components**:
- **Nunjucks Configuration**: Template engine setup
- **Asset Management**: Vite integration for SCSS/JS
- **Security Headers**: Helmet.js with CSP
- **Session Stores**: Redis and PostgreSQL adapters
- **Cookie Manager**: GDPR-compliant cookie consent
- **Error Handling**: User-friendly error pages
- **Filters**: Date, currency, time formatting

### Simple Router (`@hmcts-cft/simple-router`)

**Purpose**: File-based routing system

**Features**:
- Automatic route discovery
- Dynamic parameters (`[id].ts`)
- HTTP method exports
- Middleware composition
- Zero configuration
- Multi-directory mounting support

**Example**:
```typescript
// apps/api/src/routes/users/[id].ts
export const GET = async (req, res) => {
  const user = await getUser(req.params.id);
  res.json(user);
};
```

**Module Integration**:
```typescript
// apps/web/src/app.ts
const modulePaths = getModulePaths(); // Auto-discover modules
const routeMounts = modulePaths.map((dir) => ({ path: `${dir}/pages` }));
app.use(await createSimpleRouter(...routeMounts)); // Mount all module routes
```

## Scalability Design

- Stateless application design
- Redis-backed sessions for distribution
- Kubernetes HPA support

## Technology Stack Summary

| Layer | Technology |
|-------|------------|
| Runtime | Node.js |
| Framework | Express.js |
| Language | TypeScript |
| Database | PostgreSQL |
| ORM | Prisma |
| Cache | Redis |
| Template Engine | Nunjucks |
| UI Framework | GOV.UK Frontend |
| Build Tool | Turbo |
| Bundler | Vite |
| Testing | Vitest, Playwright |
| Container | Docker (Multi-stage Alpine) |
| Orchestration | Kubernetes + Helm |

