const MB = 1024 ** 2;

// Caps on what a run downloads and reads, so a huge or hostile zip cannot fill the pod's temporary storage (a pod
// over its ephemeral-storage limit is evicted, taking public requests with it) or its memory (each entry is read
// into memory to be checked and uploaded). Each can be set in MB, or as a count, through the environment.
const LIMITS = {
  maxZipBytes: { variable: "MIGRATION_PUBLICATION_MAX_ZIP_MB", defaultValue: 4096 * MB, unit: MB },
  maxEntryBytes: { variable: "MIGRATION_PUBLICATION_MAX_ENTRY_MB", defaultValue: 256 * MB, unit: MB },
  maxTotalUncompressedBytes: { variable: "MIGRATION_PUBLICATION_MAX_UNCOMPRESSED_MB", defaultValue: 8192 * MB, unit: MB },
  maxEntries: { variable: "MIGRATION_PUBLICATION_MAX_ZIP_ENTRIES", defaultValue: 100_000, unit: 1 },
  // Left free on the temporary disk after a download, so the pod keeps room for everything else it writes
  minFreeTempBytes: { variable: "MIGRATION_PUBLICATION_MIN_FREE_TEMP_MB", defaultValue: 1024 * MB, unit: MB }
} as const;

export function readDownloadLimits(env: NodeJS.ProcessEnv = process.env): DownloadLimits {
  return Object.fromEntries(
    Object.entries(LIMITS).map(([name, { variable, defaultValue, unit }]) => {
      const raw = env[variable]?.trim();
      if (!raw) return [name, defaultValue];
      const value = Number(raw);
      if (!Number.isFinite(value) || value <= 0) {
        console.warn(`${variable} is not a positive number; using the default`);
        return [name, defaultValue];
      }
      return [name, Math.floor(value * unit)];
    })
  ) as DownloadLimits;
}

export type DownloadLimits = Record<keyof typeof LIMITS, number>;
