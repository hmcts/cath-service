#!/usr/bin/env node

import { spawn } from 'node:child_process';
import { DefaultAzureCredential } from '@azure/identity';
import { SecretClient } from '@azure/keyvault-secrets';
import { config } from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables from .env file in the parent directory
config({ path: path.resolve(__dirname, '../.env') });

const VAULT_NAME = 'cath-bootstrap-aat';
const VAULT_URL = `https://${VAULT_NAME}.vault.azure.net`;

const SECRET_MAPPINGS = {
  // E2E test credentials
  'sso-test-system-admin-account-user': 'SSO_TEST_SYSTEM_ADMIN_EMAIL',
  'sso-test-system-admin-account-pwd': 'SSO_TEST_SYSTEM_ADMIN_PASSWORD',
  'sso-test-admin-local-account-user': 'SSO_TEST_LOCAL_ADMIN_EMAIL',
  'sso-test-admin-local-account-pwd': 'SSO_TEST_LOCAL_ADMIN_PASSWORD',
  'sso-test-admin-account-ctsc-user': 'SSO_TEST_CTSC_ADMIN_EMAIL',
  'sso-test-admin-account-ctsc-pwd': 'SSO_TEST_CTSC_ADMIN_PASSWORD',
  'sso-test-no-roles-account-user': 'SSO_TEST_NO_ROLES_EMAIL',
  'sso-test-no-roles-account-pwd': 'SSO_TEST_NO_ROLES_PASSWORD',
  'cft-valid-test-account': 'CFT_VALID_TEST_ACCOUNT',
  'cft-valid-test-account-password': 'CFT_VALID_TEST_ACCOUNT_PASSWORD',
  'cft-invalid-test-account': 'CFT_INVALID_TEST_ACCOUNT',
  'cft-invalid-test-account-password': 'CFT_INVALID_TEST_ACCOUNT_PASSWORD',
  'crime-valid-test-account': 'CRIME_IDAM_VALID_TEST_ACCOUNT',
  'crime-valid-test-account-password': 'CRIME_IDAM_VALID_TEST_ACCOUNT_PASSWORD',
  'gov-uk-notify-test-api-key': 'GOVUK_NOTIFY_API_KEY',
  // App secrets required at startup
  'session-secret': 'SESSION_SECRET',
  'sso-client-id-dev': 'SSO_CLIENT_ID',
  'sso-client-secret-dev': 'SSO_CLIENT_SECRET',
  'sso-issuer-url': 'SSO_ISSUER_URL',
  'sso-sg-system-admin': 'SSO_SYSTEM_ADMIN_GROUP_ID',
  'sso-sg-admin-ctsc': 'SSO_INTERNAL_ADMIN_CTSC_GROUP_ID',
  'sso-sg-admin-local': 'SSO_INTERNAL_ADMIN_LOCAL_GROUP_ID',
  'cft-idam-client-secret': 'CFT_IDAM_CLIENT_SECRET',
  'app-tenant': 'AZURE_TENANT_ID',
  'cath-service-api-client-id': 'CATH_SERVICE_API_CLIENT_ID',
  'cath-service-api-client-secret': 'CATH_SERVICE_API_CLIENT_SECRET',
  'cath-service-api-client-scope': 'CATH_SERVICE_API_CLIENT_SCOPE',
};

async function loadCredentialsFromAzure() {
  console.log('🔐 Loading test credentials from Azure Key Vault...');
  console.log(`📥 Fetching secrets from ${VAULT_NAME}...`);

  try {
    const credential = new DefaultAzureCredential();
    const client = new SecretClient(VAULT_URL, credential);

    const credentials = {};

    for (const [secretName, envVarName] of Object.entries(SECRET_MAPPINGS)) {
      try {
        const secret = await client.getSecret(secretName);
        credentials[envVarName] = secret.value;
        console.log(`  ✓ Loaded secret: ${secretName} → ${envVarName}`);
      } catch (error) {
        console.error(`  ❌ Failed to fetch secret: ${secretName} (${error.message})`);
        throw error;
      }
    }

    // Validate all credentials were loaded
    const missingCreds = Object.values(SECRET_MAPPINGS).filter(
      (envVar) => !credentials[envVar]
    );

    if (missingCreds.length > 0) {
      throw new Error(`Missing credentials: ${missingCreds.join(', ')}`);
    }

    console.log('✅ Test credentials loaded successfully from Key Vault');
    console.log('');
    console.log('SSO Credentials:');
    console.log(`  - System Admin: ${credentials.SSO_TEST_SYSTEM_ADMIN_EMAIL}`);
    console.log(`  - Local Admin: ${credentials.SSO_TEST_LOCAL_ADMIN_EMAIL}`);
    console.log(`  - CTSC Admin: ${credentials.SSO_TEST_CTSC_ADMIN_EMAIL}`);
    console.log(`  - No Roles User: ${credentials.SSO_TEST_NO_ROLES_EMAIL}`);
    console.log('');
    console.log('CFT IDAM Credentials:');
    console.log(`  - Valid Account: ${credentials.CFT_VALID_TEST_ACCOUNT}`);
    console.log(`  - Invalid Account: ${credentials.CFT_INVALID_TEST_ACCOUNT}`);
    console.log('');

    return credentials;
  } catch (error) {
    console.error('');
    console.error('❌ Error loading credentials from Azure Key Vault');
    console.error('');
    if (process.env.CI === 'true') {
      console.error('Running in CI - ensure the runner has Azure credentials configured:');
      console.error('  - Workload Identity (OIDC) configured for the GitHub Actions runner, OR');
      console.error('  - AZURE_CLIENT_ID, AZURE_CLIENT_SECRET, AZURE_TENANT_ID are set as env vars');
    } else {
      console.error('Please check:');
      console.error('1. You are authenticated to Azure CLI (run: az login)');
      console.error('2. You have access to the Key Vault');
      console.error('3. Your Azure subscription is set correctly');
    }
    console.error('');
    throw error;
  }
}

function credentialsAlreadyInEnvironment() {
  return Object.values(SECRET_MAPPINGS).every((envVar) => !!process.env[envVar]);
}

const SEQUENTIAL_PROJECTS_FLAG = '--sequential-projects=';

async function runPlaywright() {
  const { projects, args } = parseArgs(process.argv.slice(2));

  console.log(process.env.CI === 'true' ? 'ℹ️  Running in CI' : 'ℹ️  Running locally');
  console.log('');

  if (credentialsAlreadyInEnvironment()) {
    console.log('✅ Test credentials already present in environment, skipping Key Vault fetch');
    console.log('');
  } else {
    try {
      const credentials = await loadCredentialsFromAzure();

      // Set credentials as environment variables for Playwright
      for (const [key, value] of Object.entries(credentials)) {
        process.env[key] = value;
      }
    } catch (error) {
      console.error('Failed to load credentials from Key Vault:', error.message);
      process.exit(1);
    }
  }

  if (projects.length === 0) {
    process.exit(await spawnPlaywright(args, process.env));
  }

  // Each project gets its own invocation, so CLI filters apply to all of them (Playwright ignores
  // them for dependency projects) and no two projects ever run at the same time. Every project
  // runs even if an earlier one failed, and the exit code is the first failure's.
  // --pass-with-no-tests lets a spec path that only matches one project still pass
  let exitCode = 0;
  for (const [index, project] of projects.entries()) {
    console.log(`🎭 Running Playwright project "${project}" (${index + 1}/${projects.length})`);
    const env = index === 0 ? process.env : { ...process.env, E2E_OUTPUT_NAME: project };
    const code = await spawnPlaywright([`--project=${project}`, '--pass-with-no-tests', ...args], env);
    exitCode = exitCode || code;
  }
  process.exit(exitCode);
}

function parseArgs(rawArgs) {
  const flag = rawArgs.find((arg) => arg.startsWith(SEQUENTIAL_PROJECTS_FLAG));
  return {
    projects: flag ? flag.slice(SEQUENTIAL_PROJECTS_FLAG.length).split(',').filter(Boolean) : [],
    args: rawArgs.filter((arg) => arg !== flag),
  };
}

function spawnPlaywright(args, env) {
  console.log('🎭 Starting Playwright tests...');
  console.log('');

  return new Promise((resolve) => {
    const playwright = spawn('npx', ['playwright', 'test', ...args], {
      stdio: 'inherit',
      env,
      shell: true,
    });

    playwright.on('close', (code, signal) => {
      if (signal) console.error(`Playwright was terminated by ${signal}`);
      resolve(code ?? 1);
    });

    playwright.on('error', (error) => {
      console.error('Failed to start Playwright:', error);
      resolve(1);
    });
  });
}

runPlaywright().catch((error) => {
  console.error('Unexpected error:', error);
  process.exit(1);
});
