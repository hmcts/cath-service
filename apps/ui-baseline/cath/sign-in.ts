import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { openBlobContainer } from "../core/index.js";
import { filesStorage, loadEnvironment } from "../environments.js";
import { loadUsers, type SeedResult } from "../fixtures/manifest.js";
import { prismaRecordStore, type SeedRecords, seedRecords, testSupportRecordStore } from "./records.js";
import { cathApi } from "./run.js";
import type { SignedInUser } from "./sign-ins.js";

// Signs CaTH's fixture users in, so pages behind sign-in are captured as the user pip's baseline
// used, then creates the records signed-in pages show (records.json), which need the users first.
// How depends on the environment (environments.json): a local CaTH gets sessions written into its
// Redis (session-sign-in.ts); a deployed one is signed in to as real test accounts
// (account-sign-in.ts). Run locally with the root .env, as the web app is:
//   tsx --env-file=.env apps/ui-baseline/cath/sign-in.ts [--env aat]
const PARITY_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const { values: args } = parseArgs({ options: { env: { type: "string" } } });
const environment = await loadEnvironment(args.env);
const output = process.env.PARITY_SIGN_IN_OUTPUT ?? path.join(PARITY_DIR, "output/seed", `cath-sign-in-${environment.name}.json`);
// What seed.ts seeded, at the path it wrote it to: subscriptions go to its run's courts
const seedOutput = process.env.PARITY_SEED_OUTPUT ?? path.join(PARITY_DIR, "output/seed", `cath-${environment.name}.json`);
const users = await loadUsers();

const signIns =
  environment.cath.signIn === "session"
    ? await (await import("./session-sign-in.js")).signInWithSessions(users)
    : await (await import("./account-sign-in.js")).signInWithAccounts(environment, users);
for (const [user, reason] of Object.entries(signIns.unavailable)) console.log(`not signed in: ${user}: ${reason}`);

// Records owned by a user who could not be signed in are left out with that user
const store =
  environment.cath.signIn === "session"
    ? await prismaRecordStore()
    : testSupportRecordStore(environment.cath.apiUrl, openBlobContainer(filesStorage("cath", environment.cath, "files")));
const isDeployed = environment.cath.signIn !== "session";
const seeded = await readFile(seedOutput, "utf-8").then(
  (text) => JSON.parse(text) as SeedResult,
  () => null
);
// Records are seeded as part of the run, on its courts, and removed with it. On a deployed CaTH with
// no run (nothing was seeded), they would be left in the shared CaTH for good, so none are made; a
// local CaTH with no run gets them unmarked, at the fixture location IDs
const run = seeded?.runToken ? { token: seeded.runToken, locations: seeded.locations ?? {} } : null;
if (isDeployed && !run) console.log("no records created: nothing was seeded, so there is no run to remove them with");
const records = run ? await seedRecords(store, signIns.cathUsers, run) : isDeployed ? {} : await seedRecords(store, signIns.cathUsers);
if (environment.cath.signIn === "session") await (await import("@hmcts/postgres-prisma")).prisma.$disconnect();

// Looked up by name, never assumed: list type ids differ between environments. Through cathApi, so a
// refusal (a 502 page while CaTH deploys) is reported by its status, not as JSON that will not parse
const listTypes = Object.fromEntries(
  ((await cathApi(environment.cath.apiUrl)("GET", "/test-support/list-types")) as { id: number; name: string }[]).map((listType) => [
    listType.name,
    String(listType.id)
  ])
);

const result: SignInResult = {
  signedInAt: new Date().toISOString(),
  environment: environment.name,
  users: signIns.users,
  unavailable: signIns.unavailable,
  records,
  listTypes
};
await mkdir(path.dirname(output), { recursive: true });
await writeFile(output, `${JSON.stringify(result, null, 2)}\n`);
console.log(`signed in ${Object.keys(signIns.users).length} users and ensured ${Object.keys(records).length} records → ${output}`);

export interface SignInResult {
  signedInAt: string;
  environment: string;
  users: Record<string, SignedInUser>;
  unavailable: Record<string, string>;
  records: SeedRecords;
  // CaTH's list type id by name, for routes that take one in the path
  listTypes: Record<string, string>;
}
