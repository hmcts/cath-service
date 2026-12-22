// Import from dedicated subpaths, not the package barrels: the list-types-common
// barrel re-exports PDF utilities (nunjucks/exceljs) and the location barrel pulls
// in the Prisma repository layer — neither is needed to emit SQL and the former is
// not installed in the focused postgres deploy image.

import { type ListTypeData, listTypeData } from "@hmcts/list-types-common/list-type-data";
import { assertValidProvenances } from "@hmcts/list-types-common/list-type-provenance";
import { locationData } from "@hmcts/location/location-data";

// Transaction-scoped advisory lock taken by every deploy seeder. The 00 and 01 clusters both run the
// postgres pod against one database, and the capture/park/relink steps read before they write, so two
// interleaved seeders could capture different parked rows. Must not be Prisma Migrate's lock (72707369).
const SEED_LOCK_KEY = 20362036;

// Every table the seed may park, in parent-to-child order, with everything that references it by id.
// A reference with an ownerColumn is a join table (links are copied to the canonical id, then the
// parked links are deleted); one without is a plain foreign-key column that is updated in place.
// These are the only references to region/jurisdiction/sub_jurisdiction in the Prisma schema.
const PARKABLE_TABLES: ParkableTable[] = [
  {
    table: "region",
    idColumn: "region_id",
    references: [{ table: "location_region", column: "region_id", ownerColumn: "location_id" }]
  },
  {
    table: "jurisdiction",
    idColumn: "jurisdiction_id",
    references: [{ table: "sub_jurisdiction", column: "jurisdiction_id" }]
  },
  {
    table: "sub_jurisdiction",
    idColumn: "sub_jurisdiction_id",
    references: [
      { table: "location_sub_jurisdiction", column: "sub_jurisdiction_id", ownerColumn: "location_id" },
      { table: "list_types_sub_jurisdictions", column: "sub_jurisdiction_id", ownerColumn: "list_type_id" }
    ]
  }
];

// Deploy-time reference-data seed. Emits idempotent INSERT ... ON CONFLICT SQL from
// the TypeScript source of truth so it can be applied with `prisma db execute`. Unlike
// Prisma's non-atomic upsert (SELECT-then-INSERT in application code), ON CONFLICT is
// resolved atomically inside Postgres, so concurrent seeders across any number of pods
// converge without racing on a UniqueConstraintViolation.
export function generateSeedSql(data: ReferenceData, listTypes: ListTypeData[]): string {
  const seedRows: Record<ParkableTableName, SeedRow[]> = {
    region: data.regions.map((r) => ({ id: r.regionId, name: r.name, welshName: r.welshName })),
    jurisdiction: data.jurisdictions.map((j) => ({ id: j.jurisdictionId, name: j.name, welshName: j.welshName })),
    sub_jurisdiction: data.subJurisdictions.map((sj) => ({ id: sj.subJurisdictionId, name: sj.name, welshName: sj.welshName }))
  };

  return [
    "BEGIN;",
    `SELECT pg_advisory_xact_lock(${SEED_LOCK_KEY});`,
    // Record where each row about to be parked really belongs before parking erases its name.
    ...PARKABLE_TABLES.map((t) => generateRealignCaptureSql(t.table, t.idColumn, seedRows[t.table])),
    // Realign: region/jurisdiction/sub_jurisdiction each have UNIQUE(name) and UNIQUE(welsh_name) in
    // addition to their id primary key. ON CONFLICT can arbitrate only the id, so if an environment
    // already holds one of the seed's names/welsh_names at a *different* id (e.g. a value renamed or
    // moved to a new id in a past release that never seeded cleanly), the id-keyed upsert below throws
    // a unique violation on name/welsh_name. Parking those rows to a deterministic temp value first
    // frees the names so the upsert can place them at their canonical id.
    ...PARKABLE_TABLES.map((t) => generateRealignSql(t.table, t.idColumn, seedRows[t.table])),
    generateRegionsSql(data.regions),
    generateJurisdictionsSql(data.jurisdictions),
    generateSubJurisdictionsSql(data.subJurisdictions),
    // The canonical rows exist now, so links can move off the parked rows onto them.
    ...PARKABLE_TABLES.flatMap((t) => t.references.map((ref) => generateRelinkSql(t.table, ref))),
    // Child tables first: a parked sub-jurisdiction can still point at a parked jurisdiction.
    ...[...PARKABLE_TABLES].reverse().map(generateParkedRowCleanupSql),
    generateListTypesSql(listTypes),
    generateListTypeSubJurisdictionsSql(listTypes),
    generateListTypeSubJurisdictionReconciliationSql(listTypes, seedRows.sub_jurisdiction),
    generateSoftDeleteReconciliationSql(listTypes),
    "COMMIT;"
  ].join("\n\n");
}

// A row that clashes with a seed name/welsh_name at a non-seeded id is the same reference value sitting
// at the wrong id, so its links can be moved to the seed id without guessing. Rows at a seeded id are
// left out: the upsert restores their name and their links already point at the right id. Name matches
// win over Welsh-name matches, then the lowest seed id, so a row matching two seed rows always maps the same way.
function generateRealignCaptureSql(table: ParkableTableName, idColumn: string, seedRows: SeedRow[]): string {
  const values = seedRows.map((row) => `  (${row.id}, ${sqlStr(row.name)}, ${sqlStr(row.welshName)})`).join(",\n");
  const seededIds = seedRows.map((row) => row.id).join(", ");
  return `CREATE TEMP TABLE ${table}_realign (\n  parked_id INT PRIMARY KEY,\n  canonical_id INT NOT NULL\n) ON COMMIT DROP;\n\nINSERT INTO ${table}_realign (parked_id, canonical_id)\nSELECT DISTINCT ON (existing.${idColumn}) existing.${idColumn}, seed.id\nFROM ${table} existing\nJOIN (VALUES\n${values}\n) AS seed(id, name, welsh_name)\n  ON existing.name = seed.name OR existing.welsh_name = seed.welsh_name\nWHERE existing.${idColumn} NOT IN (${seededIds})\nORDER BY existing.${idColumn}, (existing.name = seed.name) DESC, seed.id;`;
}

// Park any row whose name or welsh_name matches a value the seed is about to insert, renaming it
// to a deterministic id-keyed placeholder so the following ON CONFLICT (id) upsert can set that
// name at its canonical id without a unique-constraint violation. A parked row whose id is absent
// from the seed keeps its placeholder: its links are moved to the canonical id by the relink step
// (using the mapping captured above) and the row itself is then removed by the cleanup step.
function generateRealignSql(table: ParkableTableName, idColumn: string, seedRows: SeedRow[]): string {
  const nameList = seedRows.map((row) => sqlStr(row.name)).join(", ");
  const welshList = seedRows.map((row) => sqlStr(row.welshName)).join(", ");
  return `UPDATE ${table} SET\n  name = '__realign_' || ${idColumn},\n  welsh_name = '__realign_w_' || ${idColumn}\nWHERE name IN (${nameList}) OR welsh_name IN (${welshList});`;
}

function generateRegionsSql(regions: ReferenceData["regions"]): string {
  const values = regions.map((r) => `  (${r.regionId}, ${sqlStr(r.name)}, ${sqlStr(r.welshName)})`).join(",\n");
  return `INSERT INTO region (region_id, name, welsh_name) VALUES\n${values}\nON CONFLICT (region_id) DO UPDATE SET\n  name = EXCLUDED.name, welsh_name = EXCLUDED.welsh_name;`;
}

function generateJurisdictionsSql(jurisdictions: ReferenceData["jurisdictions"]): string {
  const values = jurisdictions.map((j) => `  (${j.jurisdictionId}, ${sqlStr(j.name)}, ${sqlStr(j.welshName)})`).join(",\n");
  return `INSERT INTO jurisdiction (jurisdiction_id, name, welsh_name) VALUES\n${values}\nON CONFLICT (jurisdiction_id) DO UPDATE SET\n  name = EXCLUDED.name, welsh_name = EXCLUDED.welsh_name;`;
}

function generateSubJurisdictionsSql(subJurisdictions: ReferenceData["subJurisdictions"]): string {
  const values = subJurisdictions.map((sj) => `  (${sj.subJurisdictionId}, ${sqlStr(sj.name)}, ${sqlStr(sj.welshName)}, ${sj.jurisdictionId})`).join(",\n");
  return `INSERT INTO sub_jurisdiction (sub_jurisdiction_id, name, welsh_name, jurisdiction_id) VALUES\n${values}\nON CONFLICT (sub_jurisdiction_id) DO UPDATE SET\n  name = EXCLUDED.name, welsh_name = EXCLUDED.welsh_name, jurisdiction_id = EXCLUDED.jurisdiction_id;`;
}

// Moving court links (location_region, location_sub_jurisdiction) is a deliberate, narrow exception to
// "the seed never writes location data": it only touches links to rows this same transaction parked,
// which would otherwise leave those courts with no region or list types.
function generateRelinkSql(parkedTable: ParkableTableName, ref: ParkableReference): string {
  const realign = `${parkedTable}_realign`;
  if (ref.ownerColumn === undefined) {
    return `UPDATE ${ref.table} ref SET ${ref.column} = realign.canonical_id\nFROM ${realign} realign\nWHERE ref.${ref.column} = realign.parked_id;`;
  }
  const insert = `INSERT INTO ${ref.table} (${ref.ownerColumn}, ${ref.column})\nSELECT ref.${ref.ownerColumn}, realign.canonical_id\nFROM ${ref.table} ref\nJOIN ${realign} realign ON realign.parked_id = ref.${ref.column}\nON CONFLICT (${ref.ownerColumn}, ${ref.column}) DO NOTHING;`;
  const remove = `DELETE FROM ${ref.table} ref\nUSING ${realign} realign\nWHERE ref.${ref.column} = realign.parked_id;`;
  return `${insert}\n\n${remove}`;
}

// Removes rows parked by this run (now unreferenced after the relink) and rows parked by earlier
// deploys that nothing uses. A placeholder row still referenced by something cannot be matched back
// to a seed row (its real name is lost), so it is kept rather than breaking the foreign key.
// starts_with rather than LIKE because LIKE treats _ as a wildcard.
function generateParkedRowCleanupSql({ table, idColumn, references }: ParkableTable): string {
  const unreferenced = references.map((ref) => `  AND NOT EXISTS (SELECT 1 FROM ${ref.table} ref WHERE ref.${ref.column} = parked.${idColumn})`).join("\n");
  return `DELETE FROM ${table} parked\nWHERE starts_with(parked.name, '__realign_')\n${unreferenced};`;
}

function generateListTypesSql(listTypes: ListTypeData[]): string {
  const values = listTypes
    .map((lt) => {
      const shortened = lt.shortenedFriendlyName ?? lt.englishFriendlyName;
      const url = lt.urlPath || "";
      return `  (${sqlStr(lt.name)}, ${sqlStr(lt.englishFriendlyName)}, ${sqlStr(lt.welshFriendlyName)}, ${sqlStr(shortened)}, ${sqlStr(url)}, ${sqlStrOrNull(lt.defaultSensitivity)}, ${sqlStrArray(assertValidProvenances(lt.provenance))}, ${sqlBool(lt.isNonStrategic)}, NOW(), NOW())`;
    })
    .join(",\n");
  return `INSERT INTO list_types (name, friendly_name, welsh_friendly_name, shortened_friendly_name, url, default_sensitivity, allowed_provenance, is_non_strategic, created_at, updated_at) VALUES\n${values}\nON CONFLICT (name) DO UPDATE SET\n  friendly_name = EXCLUDED.friendly_name,\n  welsh_friendly_name = EXCLUDED.welsh_friendly_name,\n  shortened_friendly_name = EXCLUDED.shortened_friendly_name,\n  url = EXCLUDED.url,\n  default_sensitivity = EXCLUDED.default_sensitivity,\n  allowed_provenance = EXCLUDED.allowed_provenance,\n  is_non_strategic = EXCLUDED.is_non_strategic,\n  deleted_at = NULL,\n  updated_at = NOW();`;
}

function generateListTypeSubJurisdictionsSql(listTypes: ListTypeData[]): string {
  // list_type_id references the autoincrement list_types.id, which the TypeScript source
  // does not know — resolve it by name via a subquery so the link is stable across environments.
  const statements = listTypes.flatMap((lt) =>
    lt.subJurisdictionIds.map(
      (subJurisdictionId) =>
        `INSERT INTO list_types_sub_jurisdictions (list_type_id, sub_jurisdiction_id)\nSELECT id, ${subJurisdictionId} FROM list_types WHERE name = ${sqlStr(lt.name)}\nON CONFLICT (list_type_id, sub_jurisdiction_id) DO NOTHING;`
    )
  );
  return statements.join("\n\n");
}

// Source of truth (#2036): code owns the mappings between seeded list types and seeded
// sub-jurisdictions, so a pair removed from listTypeData (or unticked in System Admin) is deleted here.
// System Admin owns everything else: list types not in listTypeData (TEST_/E2E_ fixtures, admin-created
// and soft-deleted ones) and sub-jurisdictions not in locationData are never deleted here. The only
// change they can see is the relink step moving their mappings off a parked sub-jurisdiction.
function generateListTypeSubJurisdictionReconciliationSql(listTypes: ListTypeData[], subJurisdictionRows: SeedRow[]): string {
  const seededNames = listTypes.map((lt) => sqlStr(lt.name)).join(", ");
  const seededSubJurisdictionIds = subJurisdictionRows.map((row) => row.id).join(", ");
  const seedPairs = listTypes.flatMap((lt) => lt.subJurisdictionIds.map((subJurisdictionId) => `    (${sqlStr(lt.name)}, ${subJurisdictionId})`)).join(",\n");
  return `DELETE FROM list_types_sub_jurisdictions ltsj\nUSING list_types lt\nWHERE ltsj.list_type_id = lt.id\n  AND lt.name IN (${seededNames})\n  AND ltsj.sub_jurisdiction_id IN (${seededSubJurisdictionIds})\n  AND NOT EXISTS (\n    SELECT 1 FROM (VALUES\n${seedPairs}\n    ) AS seed(name, sub_jurisdiction_id)\n    WHERE seed.name = lt.name AND seed.sub_jurisdiction_id = ltsj.sub_jurisdiction_id\n  );`;
}

function generateSoftDeleteReconciliationSql(listTypes: ListTypeData[]): string {
  // Soft-delete any active list type no longer present in listTypeData (e.g. CRIME_DAILY_LIST).
  // TEST_/E2E_ list types live outside listTypeData and must be preserved. starts_with is used
  // rather than LIKE because LIKE treats _ as a wildcard, and escaping it depends on the
  // standard_conforming_strings setting.
  const activeNames = listTypes.map((lt) => sqlStr(lt.name)).join(", ");
  return `UPDATE list_types SET deleted_at = NOW()\nWHERE deleted_at IS NULL\n  AND name NOT IN (${activeNames})\n  AND NOT starts_with(name, 'TEST_')\n  AND NOT starts_with(name, 'E2E_');`;
}

function sqlStr(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function sqlStrArray(values: string[]): string {
  if (values.length === 0) return "ARRAY[]::text[]";
  return `ARRAY[${values.map(sqlStr).join(", ")}]::text[]`;
}

function sqlStrOrNull(value: string | null): string {
  return value === null ? "NULL" : sqlStr(value);
}

function sqlBool(value: boolean): string {
  return value ? "TRUE" : "FALSE";
}

type ReferenceData = Pick<typeof locationData, "regions" | "jurisdictions" | "subJurisdictions">;

type ParkableTableName = "region" | "jurisdiction" | "sub_jurisdiction";

interface SeedRow {
  id: number;
  name: string;
  welshName: string;
}

interface ParkableReference {
  table: string;
  column: string;
  ownerColumn?: string;
}

interface ParkableTable {
  table: ParkableTableName;
  idColumn: string;
  references: ParkableReference[];
}

// Emit the SQL to stdout when run directly (piped into `prisma db execute --stdin`).
if (import.meta.url === `file://${process.argv[1]}`) {
  process.stdout.write(generateSeedSql(locationData, listTypeData));
}
