# Single build definition for every app image in the monorepo.
#
#   docker build --target web      -t cath-web .
#   docker build --target api      -t cath-api .
#   docker build --target crons    -t cath-crons .
#   docker build --target postgres -t cath-postgres .
#   docker build --target ui-baseline -t cath-ui-baseline .

# Tag, not digest: HMCTS rebuilds this tag with base-image patches, and Renovate can only
# track the tag (the mirror needs auth to read). Alpine keeps one version per package, so
# apk packages are deliberately unpinned. See #2072.
ARG NODE_IMAGE=hmctspublic.azurecr.io/base/node:24-alpine
ARG COREPACK_VERSION=0.36.0

# ---- Toolchain ----
FROM ${NODE_IMAGE} AS toolchain
ARG COREPACK_VERSION
USER root
RUN npm install -g "corepack@${COREPACK_VERSION}" && corepack enable
WORKDIR /opt/app

# ---- Toolchain with chromium (PDF generation) ----
FROM toolchain AS toolchain-chromium
RUN apk add --no-cache chromium

# ---- Install graph ----
# Workspace manifests and lockfile only, so `yarn install` re-runs on dependency
# changes rather than on any source edit.
FROM ${NODE_IMAGE} AS install-graph
USER root
COPY . /src
RUN cd /src \
 && find . -name package.json -not -path './node_modules/*' -not -path '*/node_modules/*' -print \
    | while read -r manifest; do install -D -m 644 "$manifest" "/graph/$manifest"; done \
 && install -D -m 644 yarn.lock /graph/yarn.lock \
 && install -D -m 644 .yarnrc.yml /graph/.yarnrc.yml \
 && if [ -d .yarn ]; then cp -r .yarn /graph/.yarn; fi \
 && install -D -m 644 scripts/install-hooks.js /graph/scripts/install-hooks.js \
 && install -D -m 644 libs/postgres-prisma/prisma.config.ts /graph/libs/postgres-prisma/prisma.config.ts \
 && cp -r libs/postgres-prisma/prisma /graph/libs/postgres-prisma/prisma

# ---- Dev dependencies ----
FROM toolchain AS deps
COPY --from=install-graph --chown=hmcts:hmcts /graph /opt/app
USER hmcts
# Not --immutable: e2e-tests is a workspace in yarn.lock but excluded from the
# build context. Lockfile drift is caught by the detect-affected job instead.
RUN yarn install

# ---- Build ----
FROM deps AS build
COPY --chown=hmcts:hmcts . /opt/app
# Turbo cache mount, so unchanged packages skip recompiling. CI persists it in
# job.build-and-publish-images.yml (same id/uid/gid). Kept to the newest 1500
# files (~750 task results) by mtime. A hit doesn't refresh mtime, so a package
# that hasn't changed in a long time is eventually dropped and rebuilt once.
RUN --mount=type=cache,id=cath-turbo,target=/opt/app/.turbo,uid=1000,gid=1000 \
    yarn build \
 && if [ -d .turbo/cache ]; then \
      ls -1t .turbo/cache | tail -n +1501 | sed 's#^#.turbo/cache/#' | xargs -r rm -f; \
    fi
# Dev trees; each runtime stage installs its own production tree.
RUN find apps libs \( -name node_modules -o -name .turbo \) -type d -prune -exec rm -rf {} +

# ---- Web runtime ----
FROM toolchain-chromium AS web
COPY --from=install-graph --chown=hmcts:hmcts /graph /opt/app
USER hmcts
RUN yarn workspaces focus @hmcts/web --production
# Whole directory, not a list of subdirectories: node-config reads ./config and
# getPropertiesVolumeSecrets reads ../helm/values.yaml at startup, so a missing
# line here is a crash on deploy that no test catches.
COPY --from=build --chown=hmcts:hmcts /opt/app/apps/web ./apps/web
COPY --from=build --chown=hmcts:hmcts /opt/app/libs ./libs
# Not hoisted into toolchain: that sits above `build`, where the production
# condition resolves @hmcts/* to dist/ files the compile has not written yet.
ENV NODE_ENV=production
ENV NODE_OPTIONS='--conditions=production'
# The commit the image was built from, reported by /health/deployment so the PROD smoke
# test can tell when Flux has rolled out a promoted release (#1099). Built in, not set by
# the chart, for the reason given in ui-baseline below. Last, so a new commit rebuilds no
# layer before it.
ARG GIT_COMMIT=unknown
ENV GIT_COMMIT=${GIT_COMMIT}

WORKDIR /opt/app/apps/web
EXPOSE 8080
CMD ["node", "dist/server.js"]

# ---- API runtime ----
FROM toolchain-chromium AS api
COPY --from=install-graph --chown=hmcts:hmcts /graph /opt/app
USER hmcts
RUN yarn workspaces focus @hmcts/api --production
COPY --from=build --chown=hmcts:hmcts /opt/app/apps/api ./apps/api
COPY --from=build --chown=hmcts:hmcts /opt/app/libs ./libs
ENV NODE_ENV=production
ENV NODE_OPTIONS='--conditions=production'
# Reported by GET / (and through it /health/deployment and APIM), as for web above.
ARG GIT_COMMIT=unknown
ENV GIT_COMMIT=${GIT_COMMIT}

WORKDIR /opt/app/apps/api
EXPOSE 3001
CMD ["node", "dist/server.js"]

# ---- Crons runtime ----
FROM toolchain AS crons
COPY --from=install-graph --chown=hmcts:hmcts /graph /opt/app
USER hmcts
RUN yarn workspaces focus @hmcts/crons --production
COPY --from=build --chown=hmcts:hmcts /opt/app/apps/crons ./apps/crons
COPY --from=build --chown=hmcts:hmcts /opt/app/libs ./libs
ENV NODE_ENV=production
ENV NODE_OPTIONS='--conditions=production'

WORKDIR /opt/app/apps/crons
CMD ["node", "dist/index.js"]

# ---- Postgres migration runner ----
# start.sh runs the TypeScript sources through tsx, so this ships source and
# does not depend on `build`.
FROM toolchain AS postgres
COPY --from=install-graph --chown=hmcts:hmcts /graph /opt/app
USER hmcts
RUN yarn workspaces focus @hmcts/postgres
COPY --chown=hmcts:hmcts tsconfig.json ./tsconfig.json
COPY --chown=hmcts:hmcts libs ./libs
COPY --chown=hmcts:hmcts apps/postgres ./apps/postgres
ENV NODE_ENV=production

WORKDIR /opt/app/apps/postgres
CMD ["sh", "./start.sh"]

# ---- UI baseline (the hosted parity check, test environment only) ----
# Runs apps/ui-baseline from source through tsx, as the postgres runner does, so it ships
# source and does not depend on `build`. It takes the whole dev install: the tool seeds CaTH
# with the list-type packages' own converters and validators, from source. Chromium is Alpine's,
# as Playwright's builds do not run on Alpine; tar and zip pack runs and evidence.
FROM toolchain-chromium AS ui-baseline
RUN apk add --no-cache tar zip
COPY --from=deps --chown=hmcts:hmcts /opt/app /opt/app
USER hmcts
COPY --chown=hmcts:hmcts tsconfig.json ./tsconfig.json
COPY --chown=hmcts:hmcts libs ./libs
COPY --chown=hmcts:hmcts apps/ui-baseline ./apps/ui-baseline
ENV PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium-browser
# Not --conditions=production: the tool and the libs it uses resolve to their TypeScript sources
ENV NODE_ENV=production
# The commit the image was built from, which a check's report records (src/server.ts). Built in,
# not set by the chart: a value that changed on every deploy would replace the pod on every master
# merge, even when its image had not changed. Last, so a new commit rebuilds no layer before it.
ARG GIT_COMMIT=unknown
ENV GIT_COMMIT=${GIT_COMMIT}

WORKDIR /opt/app/apps/ui-baseline
EXPOSE 8090
CMD ["../../node_modules/.bin/tsx", "src/server.ts"]
