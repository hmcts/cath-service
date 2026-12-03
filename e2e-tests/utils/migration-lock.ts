import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// CaTH allows one migration of any kind at a time (a global lock), so the migration specs must not run at the same
// time in different Playwright workers. Each spec holds this lock for its whole file. mkdir is atomic, so only one
// worker can create the directory; a lock left by a crashed run is taken over once it's older than STALE_AFTER_MS.
const LOCK_DIR = path.join(os.tmpdir(), "cath-e2e-migration-lock");
const STALE_AFTER_MS = 15 * 60_000;
const POLL_MS = 1_000;

export async function acquireMigrationLock(timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (true) {
    try {
      await fs.mkdir(LOCK_DIR);
      return;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    const lock = await fs.stat(LOCK_DIR).catch(() => undefined);
    if (lock && Date.now() - lock.mtimeMs > STALE_AFTER_MS) {
      await fs.rm(LOCK_DIR, { recursive: true, force: true });
      continue;
    }
    if (Date.now() > deadline) throw new Error(`Timed out waiting for the E2E migration lock (${LOCK_DIR})`);
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

export async function releaseMigrationLock(): Promise<void> {
  await fs.rm(LOCK_DIR, { recursive: true, force: true });
}
