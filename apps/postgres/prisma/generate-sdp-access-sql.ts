const SDP_VIEWS = ["sdp_mat_view_artefact", "sdp_mat_view_location", "sdp_mat_view_pi_user", "sdp_mat_view_subscription"];
const VALID_USERNAME = /^[a-z_][a-z0-9_]{0,62}$/;
// Must not clash with Prisma's migration lock (72707369).
const SDP_ACCESS_LOCK_KEY = 630630;

// Emits idempotent SQL that gives the SDP login SELECT on the four SDP views and nothing else. Applied with
// `prisma db execute` by start.sh on every postgres pod start, so the role's password follows the Key Vault after a
// rotation and grants lost when a later migration recreates a view are restored. Refreshing the views is #1273's job.
export function generateSdpAccessSql(username: string, password: string): string {
  if (!VALID_USERNAME.test(username)) {
    throw new Error("SDP username must match ^[a-z_][a-z0-9_]{0,62}$");
  }
  if (password === "") {
    throw new Error("SDP password must not be empty");
  }

  const role = `"${username}"`;
  const passwordLiteral = sqlStr(password);
  const views = SDP_VIEWS.map((view) => `"${view}"`).join(", ");

  return [
    "BEGIN;",
    // The 00 and 01 clusters each run this pod against one database. Without the lock, concurrent ALTER ROLE / GRANT
    // fails the second runner with "tuple concurrently updated". Released automatically on COMMIT, ROLLBACK or a
    // dropped connection.
    `SELECT pg_advisory_xact_lock(${SDP_ACCESS_LOCK_KEY});`,
    // The EXCEPTION clause also covers a role created by hand. The password is set by the ALTER ROLE below, in the same
    // transaction, rather than here: inside the $$-quoted body a password containing $$ would end the block early.
    `DO $$\nBEGIN\n  CREATE ROLE ${role} LOGIN;\nEXCEPTION WHEN duplicate_object OR unique_violation THEN\n  NULL;\nEND\n$$;`,
    `ALTER ROLE ${role} WITH LOGIN PASSWORD ${passwordLiteral};`,
    `REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${role};`,
    `GRANT SELECT ON TABLE ${views} TO ${role};`,
    "COMMIT;"
  ].join("\n");
}

function sqlStr(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

// Emit the SQL to stdout when run directly. start.sh writes it to a umask 077 file, so it is never echoed.
if (import.meta.url === `file://${process.argv[1]}`) {
  process.stdout.write(generateSdpAccessSql(process.env.SDP_USER ?? "", process.env.SDP_PASS ?? ""));
}
