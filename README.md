# Court and Tribunal Hearings (CaTH)

CaTH is the HMCTS service that publishes court and tribunal hearing lists and makes them available to the public, the media and other users.

## Tech Stack

- **Express 5 and TypeScript**, as ES modules, in a Yarn workspaces monorepo built with Turborepo
- **GOV.UK Frontend and Nunjucks** for pages, with Welsh on every page. `libs/web-core` also sets up Helmet security headers (CSP with script nonces, HSTS), cookie consent, sessions (Redis or Postgres store) and the Vite asset pipeline with SCSS
- **PostgreSQL with Prisma** for data, and **Redis** for sessions
- **`@hmcts-cft/simple-router`** for file-based routing: a file in `apps/web/src/pages/` becomes a route. It supports dynamic segments (`[id].ts`), one export per HTTP method (`GET`, `POST`, …), and arrays of middleware as a handler
- **`@hmcts-cft/cloud-native-platform`** for Kubernetes readiness and liveness checks, properties-volume and Key Vault secrets, and Application Insights
- **Vitest and Playwright** for tests, and **Biome** for linting and formatting
- **Docker, Helm and GitHub Actions** for building and deploying to Kubernetes

## Project Structure

```
cath-service/
├── apps/                       # Deployable applications
│   ├── web/                    # Web frontend (Express 5 + Nunjucks)
│   │   └── src/pages/          # Page controllers, templates, content and tests (auto-discovered)
│   ├── api/                    # REST API, including publication ingestion
│   ├── crons/                  # Scheduled jobs, chosen by the SCRIPT_NAME env var
│   └── postgres/               # Migrations and seed data deployment
├── libs/                       # Feature modules (explicitly registered in the apps)
│   ├── list-types/             # One package per list type, plus shared *-common packages
│   ├── postgres-prisma/        # All Prisma schemas (prisma/schema/) and the Prisma client
│   ├── web-core/               # GOV.UK Frontend setup, layouts and shared content
│   ├── publication/            # Publications (artefacts) and their processing
│   ├── auth/                   # Sign-in (SSO, CFT IDAM, Crime IDAM)
│   └── ...                     # Accounts, subscriptions, notifications, admin pages and more
├── e2e-tests/                  # End-to-end tests (Playwright)
├── docs/                       # Architecture, API spec and ticket history
└── package.json                # Root configuration
```

## Getting Started

### Prerequisites

- Node.js 24, at the version in `.nvmrc` (`nvm install` picks it up). CI and the production images use the same version.
- Yarn 4+
- Docker (optional, for PostgreSQL)
- Azure CLI (required for SSO - see Azure Authentication Setup below)
- mkcert (required for HTTPS in local development - see HTTPS Local Development Setup below)

### Quick Setup

```bash
# Install dependencies
yarn install

# Generate HTTPS certificates for local development
yarn workspace @hmcts/web certs:generate

# Run development server
yarn dev
```

The application will be available at **https://localhost:8080** (HTTPS only). See [HTTPS Local Development Setup](#https-local-development-setup) for more details.

### Azure Authentication Setup (One-Time Setup for SSO)

To work with SSO locally, you need to authenticate with Azure to access Key Vault secrets:

1. **Install Azure CLI** (if not already installed):
   ```bash
   # macOS
   brew install azure-cli

   # Windows
   winget install Microsoft.AzureCLI

   # Linux
   curl -sL https://aka.ms/InstallAzureCLIDeb | sudo bash
   ```

2. **Login to Azure**:
   ```bash
   az login
   ```
   This will open a browser window for authentication.

3. **Set the correct subscription**:
   ```bash
   az account set --subscription DCD-CNP-DEV
   ```
   This is the subscription holding the `cath-aat` and `cath-bootstrap-aat` key vaults.

4. **Verify your setup**:
   ```bash
   az account show
   ```

5. **Create your `.env`**:
   ```bash
   cp apps/web/.env.example .env
   ```
   Note the `.env` lives at the **repository root**, not in `apps/web` — that is the path
   both `yarn dev` and the E2E runner load it from. Set `SESSION_SECRET` in it (for example
   `openssl rand -hex 32`): the web app refuses to start without one.

6. **Start the application**:
   ```bash
   yarn dev
   ```

**Note**: SSO secrets (client ID, client secret, group IDs, etc.) are automatically loaded from the `cath-aat` Azure Key Vault when you run the application. You must be authenticated via `az login` for this to work. The vault name is built from the `keyVaults` key in `apps/web/helm/values.dev.yaml` (`cath`) plus `VAULT_URI_SUFFIX` from your `.env` (`aat`), so leave `VAULT_URI_SUFFIX=aat` set.

### HTTPS Local Development Setup

The application requires HTTPS for local development to ensure production parity, secure cookies, and proper SSO functionality. Self-signed HTTP requests will not work - the application only serves HTTPS.

#### Why HTTPS?

- **SSO Integration**: Azure AD SSO requires HTTPS redirect URLs in production. Using HTTPS locally ensures consistent behavior.
- **Secure Cookies**: Session cookies with `secure` flag only work over HTTPS.
- **Production Parity**: Deployed environments use HTTPS, so local development should match.

#### Setup Instructions

1. **Install mkcert** (if not already installed):

   ```bash
   # macOS
   brew install mkcert

   # Windows
   choco install mkcert

   # Linux (Debian/Ubuntu)
   sudo apt install libnss3-tools
   wget https://github.com/FiloSottile/mkcert/releases/download/v1.4.4/mkcert-v1.4.4-linux-amd64
   sudo mv mkcert-v1.4.4-linux-amd64 /usr/local/bin/mkcert
   sudo chmod +x /usr/local/bin/mkcert

   # Other Linux distributions
   # See https://github.com/FiloSottile/mkcert#installation
   ```

2. **Install local CA** (one-time setup):

   ```bash
   mkcert -install
   ```

   This installs mkcert's root certificate in your system's trust store, so certificates generated by mkcert will be trusted by your browser without warnings.

3. **Generate certificates**:

   ```bash
   yarn workspace @hmcts/web certs:generate
   ```

   This creates:
   - `apps/web/certs/localhost.pem` (certificate)
   - `apps/web/certs/localhost-key.pem` (private key)

4. **Start the application**:

   ```bash
   yarn dev
   ```

   You should see: `🔒 Web server running on https://localhost:8080`

5. **Access the application**:

   Open **https://localhost:8080** in your browser (note the `https://`).

   ⚠️ **HTTP will not work**: If you try `http://localhost:8080`, you will get a connection error. The application only serves HTTPS when certificates are present.

#### Troubleshooting

**Browser shows "Not Secure" warning:**
- Run `mkcert -install` to install the local CA
- Restart your browser after installation

**"Connection refused" error:**
- Check that certificates exist: `ls apps/web/certs/`
- Regenerate certificates: `yarn workspace @hmcts/web certs:generate`
- Check the server is running: `yarn dev`

**Server uses HTTP instead of HTTPS:**
- Certificates are missing - run `yarn workspace @hmcts/web certs:generate`
- Check that certificates exist in `apps/web/certs/`

**Certificates expired or need regeneration:**
```bash
# Remove old certificates
rm -rf apps/web/certs/

# Generate new certificates
yarn workspace @hmcts/web certs:generate
```

### Docker Services

The development environment uses Docker Compose for PostgreSQL and Redis. Note that **non-standard ports** are used to avoid conflicts with local installations:

| Service | Port | Standard Port |
|---------|------|---------------|
| PostgreSQL | 5433 | 5432 |
| Redis | 6380 | 6379 |

If you need to connect to these services directly:

```bash
# PostgreSQL
psql -h localhost -p 5433 -U postgres -d postgres

# Redis CLI
redis-cli -p 6380
```

### Running without Docker

For environments with no Docker (for example a virtual agent pod), run the same dependencies as host processes on the same ports (PostgreSQL 5433, Redis 6380, Azurite 10000):

```bash
yarn dev:up:nodocker     # start services, run migrations, seed
yarn dev:down:nodocker   # stop services (data is kept in .nodocker/)
scripts/dev-nodocker.sh status
```

The first run installs `embedded-postgres` and `azurite` into `.nodocker/` (gitignored) and builds Redis from source, so it needs `gcc`, `make` and network access; this takes a minute or two.

### Services

| Service | URL | Description |
|---------|-----|-------------|
| Web Application | https://localhost:8080 | Main web interface with GOV.UK styling (HTTPS only) |
| API Server | http://localhost:3001 | REST API backend |
| Prisma Studio | Run `yarn workspace @hmcts/postgres run studio` | Database management UI |

### Using Claude Code in the devcontainer

This repo is set up for agentic development: Claude Code plans, writes and reviews code, and you make the decisions. Run it inside the devcontainer, because `.claude/run.sh` starts it without permission prompts. The container keeps it away from the rest of your filesystem, but not your cloud credentials: `~/.azure` and `~/.kube` are mounted in.

1. **Open the devcontainer.** You need Docker and either VS Code with the [Dev Containers](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-containers) extension (**Reopen in Container**) or IntelliJ IDEA Ultimate (open `.devcontainer/devcontainer.json` and use the gutter icon).
2. **Log in to Azure** in a container terminal with `az login`. `run.sh` reads the AI Gateway key from the `sps-ai-kv-sbox` Key Vault, and Claude Code refreshes its gateway token from your login every 5 minutes.
3. **Start Claude Code** from the repo root with `.claude/run.sh`, never with `claude` on your machine. Arguments are passed through, for example `.claude/run.sh --continue`.
4. **Run `/onboarding` first.** It explains what CaTH is, how Claude is used in this repo and where the docs are, then offers an interactive deep dive.

Work tickets through the `/qk-*` commands in "Ways of Working" in [`CLAUDE.md`](CLAUDE.md). You own every line of any PR you open.

## Configuration & Secrets Management

### Environment Configuration Strategy

The application uses a three-tier configuration approach to handle different deployment scenarios:

#### 1. Local Development (Azure Key Vault + .env files)
For local development, configuration is split between Azure Key Vault (for sensitive SSO secrets) and `.env` files (for local configuration):

**Secrets loaded from Azure Key Vault** (requires `az login`):
- `SSO_CLIENT_ID` - Azure AD application client ID
- `SSO_CLIENT_SECRET` - Azure AD application client secret
- `SSO_ISSUER_URL` - Azure AD issuer URL
- `SSO_SYSTEM_ADMIN_GROUP_ID` - System admin Azure AD group ID
- `SSO_INTERNAL_ADMIN_CTSC_GROUP_ID` - CTSC admin Azure AD group ID
- `SSO_INTERNAL_ADMIN_LOCAL_GROUP_ID` - Local admin Azure AD group ID

**Local configuration in `.env` files**:
```bash
# .env (repository root — copy from apps/web/.env.example)
LOCAL_DEV=true
VAULT_URI_SUFFIX=aat
PORT=8080
BASE_URL=https://localhost:8080
SESSION_SECRET=<output of openssl rand -hex 32>
REDIS_URL=redis://localhost:6380
SSO_ALLOW_HTTP_REDIRECT=true
# ... other non-sensitive configuration
```

- The `.env` file contains only local configuration (ports, URLs, etc.)
- Sensitive SSO secrets are never stored in `.env` files
- Never commit `.env` files to version control

#### 2. Azure Key Vault Configuration

**Local Development:**
- Vault: `cath-aat` (from `keyVaults: cath` in `apps/web/helm/values.dev.yaml` + `VAULT_URI_SUFFIX=aat`)
- Secrets: Uses `-dev` suffixed secret names for SSO (e.g., `sso-client-id-dev`)
- Authentication: Requires `az login` against `DCD-CNP-DEV`

**E2E test credentials (local and pipeline):**
- Vault: `cath-bootstrap-aat`
- Read by `e2e-tests/run-with-credentials.js` locally and by `job.e2e-test.yml` in CI
- Kept separate from `cath-aat` so test-account credentials are never mounted into running pods

**Deployed Environments:**
- Vault: `cath-{ENV}` (e.g., `cath-aat`)
- Secrets: Uses production secret names (e.g., `sso-client-id`)
- Authentication: Automatic via managed identity

**Configured Secrets:**

| Azure Key Vault Secret | Environment Variable | Description |
|------------------------|---------------------|-------------|
| `sso-client-id` | `SSO_CLIENT_ID` | Azure AD application client ID |
| `sso-client-secret` | `SSO_CLIENT_SECRET` | Azure AD application client secret |
| `sso-issuer-url` | `SSO_ISSUER_URL` | Azure AD issuer URL |
| `sso-sg-system-admin` | `SSO_SYSTEM_ADMIN_GROUP_ID` | System admin Azure AD group ID |
| `sso-sg-admin-ctsc` | `SSO_INTERNAL_ADMIN_CTSC_GROUP_ID` | CTSC admin Azure AD group ID |
| `sso-sg-admin-local` | `SSO_INTERNAL_ADMIN_LOCAL_GROUP_ID` | Local admin Azure AD group ID |

#### 3. How It Works

The application automatically determines how to load configuration:

1. **Process Environment Variables** (Local Development):
   - Reads from `process.env`
   - Populated from `.env` files
   - Highest priority

2. **Azure Key Vault** (Deployed Environments):
   - Helm chart configures Key Vault integration (`apps/web/helm/values.yaml`)
   - Secrets mounted as environment variables in Kubernetes pods
   - Automatic via `configurePropertiesVolume()` in `libs/cloud-native-platform`

3. **Configuration Object** (Fallback):
   - Uses Node.js `config` library
   - Mapping defined in `apps/web/config/custom-environment-variables.json`

#### SSO Redirect URL Configuration

The SSO redirect URL is automatically constructed from the `BASE_URL` environment variable:

```typescript
// Redirect URL: {BASE_URL}/sso/return

// Local development
BASE_URL=https://localhost:8080
// Results in: https://localhost:8080/sso/return

// Production (via Helm chart)
BASE_URL=https://cath-web.prod.platform.hmcts.net
// Results in: https://cath-web.prod.platform.hmcts.net/sso/return
```

#### Adding New Secrets

To add a new secret to the Key Vault integration:

1. Add the secret to the `cath-{env}` Key Vault (currently `cath-aat`)
2. Update `apps/web/helm/values.yaml`:
```yaml
keyVaults:
  cath:
    secrets:
      - name: my-secret-name      # Key Vault secret name
        alias: MY_ENV_VAR         # Environment variable name
```
3. Update `apps/web/config/custom-environment-variables.json`:
```json
{
  "MY_ENV_VAR": "MY_ENV_VAR"
}
```
4. Add to `.env` and `.env.example` for local development

## Development

### Available Commands

```bash
# Development
yarn dev                        # Start all services concurrently

# Testing
yarn test                       # Run all tests across workspaces
yarn test:e2e                   # Playwright E2E tests
yarn test:coverage              # Generate coverage report

# Code Quality
yarn lint:fix                    # Run Biome linter
yarn format                     # Format code with Biome

# Database Operations
yarn db:migrate                 # Apply migrations  
yarn db:migrate:dev             # Auto apply migrations, add new migrations if necessary
yarn db:generate                # Generate the Prisma client
yarn db:studio                  # Open Prisma Studio
yarn db:drop                    # Drop all tables and reset the database
```

### Creating a New Feature Module

Feature modules live in `libs/`, and their pages live in `apps/web/src/pages/`. Follow "Module Development Guidelines" in [`CLAUDE.md`](CLAUDE.md) for the module structure, `package.json`, `tsconfig.json` and how to register the module in the apps. Also add the module as a dependency of each app that uses it (`"@hmcts/my-feature": "workspace:*"` in that app's `package.json`). For a new list type, also follow "List Type Implementation" in the same file.

### Database Schema Management

All Prisma schemas are centralized in **`libs/postgres-prisma/prisma/schema/`** with one file per feature domain.

**Schema Organization:**
```
libs/postgres-prisma/
├── prisma.config.ts            # Points to prisma/schema directory
└── prisma/
    └── schema/                 # All .prisma files live here
        ├── base.prisma         # Datasource and generator config
        ├── audit-log.prisma    # Audit log models
        ├── location.prisma     # Location models
        ├── subscription.prisma # Subscription models
        └── ...                 # One file per domain
```

**Adding a New Schema File:**

1. Create your schema in `libs/postgres-prisma/prisma/schema/{feature-name}.prisma`:
```prisma
// libs/postgres-prisma/prisma/schema/my-feature.prisma

model MyFeature {
  id        String   @id @default(cuid())
  name      String
  createdAt DateTime @default(now()) @map("created_at")
  updatedAt DateTime @updatedAt @map("updated_at")

  @@map("my_feature")
}
```

2. Generate the Prisma client:
```bash
yarn db:generate
```

3. Use in your services:
```typescript
import { prisma } from "@hmcts/postgres-prisma";

const feature = await prisma.myFeature.findUnique({ where: { id } });
```

**Schema Naming Conventions:**
- **File names**: kebab-case (`audit-log.prisma`, `list-search-config.prisma`)
- **Models**: PascalCase (`User`, `CaseDocument`)
- **Tables**: singular snake_case via `@@map("user")`
- **Fields**: camelCase in code, snake_case in DB via `@map`

**Important Notes:**
- **Never create `prisma/` directories in feature modules** - all schemas are centralized
- **Prisma automatically merges** all `.prisma` files in the schema directory
- **One schema per domain** keeps models organized and maintainable
- **Migrations apply to all schemas** - run `yarn db:migrate:dev` from the root

## Testing Strategy

| Type | Tool | Location | Purpose |
|------|------|----------|---------|
| **Unit Tests** | Vitest | Co-located `*.test.ts` | Business logic validation |
| **E2E Tests** | Playwright | `e2e-tests/` | User journey validation |
| **Template Tests** | Vitest + `@hmcts/test-support` | Co-located `*.njk.test.ts` | Rendered Nunjucks structure |
| **Accessibility Tests** | Axe-core + Playwright | `e2e-tests/` | WCAG 2.2 AA compliance |

```bash
# Run specific test suites
yarn test                   # Unit tests
yarn test:e2e               # E2E tests
yarn test:coverage          # Coverage report
```

### Nightly E2E tests

Tests tagged `@nightly` don't run on PRs or on master. PR and master E2E use `--grep-invert "@nightly"`, so they only run in the **Nightly Tests** workflow (`.github/workflows/nightly.yml`). That workflow runs at 07:30 UK time on weekdays against a local stack started in CI. It avoids the overnight and weekend staging (AAT) auto-shutdown, because the tests sign in through CFT IDAM on AAT. `yarn test:e2e:all` runs the same suite locally.

- **Before merging:** add the `run-nightly` label to your PR. The nightly runs on that PR, and runs again on every push while the label is on. Removing the label stops later runs but not one already in progress.
- **Manual runs:** `workflow_dispatch` only works from master. The Azure federated credential trusts master and `pull_request` subjects, not other branches, so a dispatch from a branch fails at Azure login with `AADSTS700213`.
- **Failures:** a failed run on master posts to the team's Slack channel through the webhook the watchdog uses (`slack-webhook-url` in `cath-aat`).

## Security

The GitHub Action pipelines contain a number of security checks, including:

- **Dependency scanning**: OSV-Scanner checks dependencies for known vulnerabilities (`job.osv-scanner.yml`)
- **SonarQube**: SAST analysis for code quality and security (`job.test.yml`)
- **Fortify on Demand**: SAST scan in the nightly workflow (`nightly.yml`, `fortify` job), submitted to FoD release `208563` on the `mojuk` tenant. Results are in the FoD portal, not in GitHub. It signs in with a personal access token (`api-tenant` scope) held in `cath-aat` as `fortify-username` and `fortify-access-token`; when that token expires or its owner leaves, replace both secrets.
  - **To test a change:** add the `run-fortify` label to the PR. The scan runs once per labelling, not on each push, because FoD rejects a new scan while one is still running on the release. A labelled run waits for the scan to finish, so a failed scan fails the job; the scheduled run only submits it.

## License

MIT
