import type { ListTypeData } from "@hmcts/list-types-common/list-type-data";
import type { locationData } from "@hmcts/location/location-data";
import { describe, expect, it } from "vitest";
import { generateSeedSql } from "./generate-seed-sql.js";

// Synthetic fixture: includes an apostrophe (quote escaping), a null defaultSensitivity,
// locations (which must not be seeded), the two ET list types that must reach STG, and
// a flat-file-only list type with no urlPath to prove the empty-string url coercion.
const LOCATION_DATA: typeof locationData = {
  regions: [
    { regionId: 1, name: "London", welshName: "Llundain" },
    { regionId: 2, name: "Midlands", welshName: "Canolbarth" }
  ],
  jurisdictions: [{ jurisdictionId: 1, name: "Civil", welshName: "Sifil" }],
  subJurisdictions: [
    { subJurisdictionId: 3, name: "Employment", welshName: "Cyflogaeth", jurisdictionId: 1 },
    { subJurisdictionId: 4, name: "Magistrates' Court", welshName: "Llys Ynadon", jurisdictionId: 1 }
  ],
  locations: [
    {
      locationId: 10,
      name: "Birmingham Magistrates' Court",
      welshName: "Llys Ynadon Birmingham",
      regions: [2],
      subJurisdictions: [3, 4],
      cautionMessage: "<strong>Please note:</strong> Lists aren't published before 10am.",
      welshCautionMessage: "<strong>Sylwer:</strong> Rhybudd prawf"
    },
    {
      locationId: 11,
      name: "Empty Court",
      welshName: "Llys Gwag",
      regions: [],
      subJurisdictions: []
    }
  ]
};

const LIST_TYPES: ListTypeData[] = [
  {
    name: "ET_DAILY_LIST",
    englishFriendlyName: "Employment Tribunals Daily List",
    welshFriendlyName: "Rhestr Ddyddiol",
    provenance: ["CFT_IDAM"],
    urlPath: "et-daily-list",
    isNonStrategic: false,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "ET Daily List",
    subJurisdictionIds: [3]
  },
  {
    name: "ET_FORTNIGHTLY_PRESS_LIST",
    englishFriendlyName: "Employment Tribunals Fortnightly Press List",
    welshFriendlyName: "Rhestr y Wasg",
    provenance: ["CFT_IDAM"],
    urlPath: "et-fortnightly-list",
    isNonStrategic: true,
    defaultSensitivity: null,
    subJurisdictionIds: [3, 4]
  },
  {
    name: "FLAT_FILE_ONLY_LIST",
    englishFriendlyName: "Flat File Only List",
    welshFriendlyName: "Rhestr Ffeil Wastad",
    provenance: ["CFT_IDAM"],
    isNonStrategic: false,
    defaultSensitivity: "Public",
    subJurisdictionIds: [4]
  }
];

const MAPPING_INSERT = "INSERT INTO list_types_sub_jurisdictions (list_type_id, sub_jurisdiction_id)\nSELECT id,";
const RECONCILIATION_DELETE = "DELETE FROM list_types_sub_jurisdictions ltsj\nUSING list_types lt";

function generate(): string {
  return generateSeedSql(LOCATION_DATA, LIST_TYPES);
}

describe("generateSeedSql", () => {
  it("should wrap the whole seed in a single transaction", () => {
    const sql = generate();

    expect(sql.trimStart().startsWith("BEGIN;")).toBe(true);
    expect(sql.trimEnd().endsWith("COMMIT;")).toBe(true);
  });

  it("should realign name/welsh_name collisions before inserting so ON CONFLICT (id) never hits a name conflict", () => {
    const sql = generate();

    // Each id-keyed table parks any pre-existing row holding a seed name/welsh_name.
    for (const [table, idColumn] of [
      ["region", "region_id"],
      ["jurisdiction", "jurisdiction_id"],
      ["sub_jurisdiction", "sub_jurisdiction_id"]
    ]) {
      expect(sql).toContain(`UPDATE ${table} SET\n  name = '__realign_' || ${idColumn},\n  welsh_name = '__realign_w_' || ${idColumn}\nWHERE name IN (`);
    }
    // The seed names appear in the WHERE clause of the realign, and the realign precedes the insert.
    expect(sql.indexOf("UPDATE region SET")).toBeLessThan(sql.indexOf("INSERT INTO region ("));
    expect(sql).toContain("WHERE name IN ('London'");
    expect(sql).toContain("WHERE name IN ('Employment', 'Magistrates'' Court')");
  });

  it("should emit an atomic ON CONFLICT insert for every reference table", () => {
    const sql = generate();

    expect(sql).toContain("INSERT INTO region (region_id, name, welsh_name) VALUES");
    expect(sql).toContain("ON CONFLICT (region_id) DO UPDATE SET");
    expect(sql).toContain("INSERT INTO jurisdiction (jurisdiction_id, name, welsh_name) VALUES");
    expect(sql).toContain("ON CONFLICT (jurisdiction_id) DO UPDATE SET");
    expect(sql).toContain("INSERT INTO sub_jurisdiction (sub_jurisdiction_id, name, welsh_name, jurisdiction_id) VALUES");
    expect(sql).toContain("ON CONFLICT (sub_jurisdiction_id) DO UPDATE SET");
    expect(sql).toContain("INSERT INTO list_types");
    expect(sql).toContain("ON CONFLICT (name) DO UPDATE SET");
  });

  it("should double single quotes so apostrophes do not break the SQL string", () => {
    const sql = generate();

    expect(sql).toContain("'Magistrates'' Court'");
    expect(sql).not.toContain("'Magistrates' Court'");
  });

  it("should emit a literal NULL for a null default_sensitivity", () => {
    const sql = generate();

    // ET_FORTNIGHTLY_PRESS_LIST has null sensitivity; the value must be unquoted NULL,
    // sitting immediately before the provenance/is_non_strategic columns.
    expect(sql).toContain("NULL, ARRAY['CFT_IDAM']::text[], TRUE");
    expect(sql).not.toContain("'null'");
  });

  it("should coerce an omitted urlPath to an empty-string url", () => {
    const sql = generate();

    // FLAT_FILE_ONLY_LIST has no urlPath; the url column must be an empty string, not NULL or undefined.
    expect(sql).toContain("'FLAT_FILE_ONLY_LIST', 'Flat File Only List', 'Rhestr Ffeil Wastad', 'Flat File Only List', '', 'Public'");
  });

  it("should resolve list_type_id by name subquery for every sub-jurisdiction link", () => {
    const sql = generate();

    expect(sql).toContain("SELECT id, 3 FROM list_types WHERE name = 'ET_DAILY_LIST'");
    expect(sql).toContain("SELECT id, 3 FROM list_types WHERE name = 'ET_FORTNIGHTLY_PRESS_LIST'");
    expect(sql).toContain("SELECT id, 4 FROM list_types WHERE name = 'ET_FORTNIGHTLY_PRESS_LIST'");
    expect(sql).toContain("ON CONFLICT (list_type_id, sub_jurisdiction_id) DO NOTHING;");
  });

  it("should reset deleted_at to NULL when a list type is re-seeded", () => {
    const sql = generate();

    expect(sql).toContain("deleted_at = NULL");
  });

  it("should never write is_hidden so an admin's hide setting survives a redeploy", () => {
    const sql = generate();

    expect(sql).not.toContain("is_hidden");
  });

  it("should soft-delete active list types absent from the source data, preserving TEST_/E2E_ fixtures", () => {
    const sql = generate();

    expect(sql).toContain("UPDATE list_types SET deleted_at = NOW()");
    expect(sql).toContain("name NOT IN ('ET_DAILY_LIST', 'ET_FORTNIGHTLY_PRESS_LIST', 'FLAT_FILE_ONLY_LIST')");
    expect(sql).toContain("AND NOT starts_with(name, 'TEST_')");
    expect(sql).toContain("AND NOT starts_with(name, 'E2E_')");
    const reconciliation = sql.slice(sql.indexOf("UPDATE list_types SET deleted_at"));
    expect(reconciliation.slice(0, reconciliation.indexOf(";"))).not.toContain("LIKE");
  });

  it("should include both Employment Tribunal list types", () => {
    const sql = generate();

    expect(sql).toContain("'ET_DAILY_LIST'");
    expect(sql).toContain("'ET_FORTNIGHTLY_PRESS_LIST'");
  });

  it("should order inserts so foreign keys resolve (parents before children)", () => {
    const sql = generate();
    const order = ["INSERT INTO region (", "INSERT INTO jurisdiction (", "INSERT INTO sub_jurisdiction (", "INSERT INTO list_types (", MAPPING_INSERT];
    const positions = order.map((marker) => sql.indexOf(marker));

    expect(positions.every((p) => p >= 0)).toBe(true);
    const sorted = [...positions].sort((a, b) => a - b);
    expect(positions).toEqual(sorted);
  });

  it("should not seed location data, and only write court links to move them off rows this run parked", () => {
    const sql = generate();

    for (const table of ["location", "location_reference", "location_metadata"]) {
      expect(sql).not.toMatch(new RegExp(`(INSERT INTO|UPDATE|DELETE FROM) ${table}\\b`));
    }
    // The only allowed court-link writes move links off rows this transaction parked.
    for (const [table, realign] of [
      ["location_region", "region_realign"],
      ["location_sub_jurisdiction", "sub_jurisdiction_realign"]
    ]) {
      const writes = statements(sql).filter((s) => new RegExp(`^(INSERT INTO|UPDATE|DELETE FROM) ${table}\\b`).test(s));
      expect(writes).toHaveLength(2);
      for (const write of writes) {
        expect(write).toMatch(new RegExp(`(JOIN|USING) ${realign} realign`));
        expect(write).toContain("realign.parked_id");
      }
    }
    expect(sql).not.toContain("Birmingham Magistrates");
    expect(sql).not.toContain("Empty Court");
  });

  describe("advisory lock", () => {
    it("should take a transaction-scoped advisory lock straight after BEGIN", () => {
      const sql = generate();

      expect(statements(sql)[1]).toMatch(/^SELECT pg_advisory_xact_lock\(\d+\);$/);
    });

    it("should not reuse Prisma Migrate's advisory lock key", () => {
      const sql = generate();

      expect(statements(sql)[1]).not.toContain("72707369");
    });
  });

  describe("parked row relinking", () => {
    it("should capture each parkable table into an ON COMMIT DROP temp table before parking it", () => {
      const sql = generate();

      for (const table of ["region", "jurisdiction", "sub_jurisdiction"]) {
        expect(sql).toContain(`CREATE TEMP TABLE ${table}_realign (\n  parked_id INT PRIMARY KEY,\n  canonical_id INT NOT NULL\n) ON COMMIT DROP;`);
        expect(sql.indexOf(`INSERT INTO ${table}_realign`)).toBeLessThan(sql.indexOf(`UPDATE ${table} SET\n  name = '__realign_'`));
      }
      expect(sql.indexOf("CREATE TEMP TABLE region_realign")).toBeLessThan(sql.indexOf("CREATE TEMP TABLE jurisdiction_realign"));
      expect(sql.indexOf("CREATE TEMP TABLE jurisdiction_realign")).toBeLessThan(sql.indexOf("CREATE TEMP TABLE sub_jurisdiction_realign"));
    });

    it("should capture only rows outside the seeded ids, matching on name first and then Welsh name", () => {
      const sql = generate();

      expect(statementStartingWith(sql, "INSERT INTO region_realign")).toContain("WHERE existing.region_id NOT IN (1, 2)");
      expect(statementStartingWith(sql, "INSERT INTO jurisdiction_realign")).toContain("WHERE existing.jurisdiction_id NOT IN (1)");
      const capture = statementStartingWith(sql, "INSERT INTO sub_jurisdiction_realign");
      expect(capture).toContain("SELECT DISTINCT ON (existing.sub_jurisdiction_id) existing.sub_jurisdiction_id, seed.id");
      expect(capture).toContain("(3, 'Employment', 'Cyflogaeth')");
      expect(capture).toContain("(4, 'Magistrates'' Court', 'Llys Ynadon')");
      expect(capture).toContain("ON existing.name = seed.name OR existing.welsh_name = seed.welsh_name");
      expect(capture).toContain("WHERE existing.sub_jurisdiction_id NOT IN (3, 4)");
      expect(capture).toContain("ORDER BY existing.sub_jurisdiction_id, (existing.name = seed.name) DESC, seed.id;");
    });

    it("should move join-table links to the canonical id, then delete the parked links", () => {
      const sql = generate();

      for (const [table, owner, column, realign] of [
        ["location_region", "location_id", "region_id", "region_realign"],
        ["location_sub_jurisdiction", "location_id", "sub_jurisdiction_id", "sub_jurisdiction_realign"],
        ["list_types_sub_jurisdictions", "list_type_id", "sub_jurisdiction_id", "sub_jurisdiction_realign"]
      ]) {
        const insert = statementStartingWith(sql, `INSERT INTO ${table} (${owner}, ${column})\nSELECT ref.`);
        expect(insert).toContain(`JOIN ${realign} realign ON realign.parked_id = ref.${column}`);
        expect(insert).toContain(`ON CONFLICT (${owner}, ${column}) DO NOTHING;`);
        const remove = statementStartingWith(sql, `DELETE FROM ${table} ref`);
        expect(remove).toBe(`DELETE FROM ${table} ref\nUSING ${realign} realign\nWHERE ref.${column} = realign.parked_id;`);
        expect(sql.indexOf(insert)).toBeLessThan(sql.indexOf(remove));
      }
    });

    it("should repoint sub-jurisdictions from a parked jurisdiction with a single UPDATE", () => {
      const sql = generate();

      expect(sql).toContain(
        "UPDATE sub_jurisdiction ref SET jurisdiction_id = realign.canonical_id\nFROM jurisdiction_realign realign\nWHERE ref.jurisdiction_id = realign.parked_id;"
      );
    });

    it("should delete unreferenced parked rows with starts_with, child tables first", () => {
      const sql = generate();

      const subJurisdictionCleanup = statementStartingWith(sql, "DELETE FROM sub_jurisdiction parked");
      const jurisdictionCleanup = statementStartingWith(sql, "DELETE FROM jurisdiction parked");
      const regionCleanup = statementStartingWith(sql, "DELETE FROM region parked");
      expect(subJurisdictionCleanup).toContain("WHERE starts_with(parked.name, '__realign_')");
      expect(subJurisdictionCleanup).toContain(
        "NOT EXISTS (SELECT 1 FROM location_sub_jurisdiction ref WHERE ref.sub_jurisdiction_id = parked.sub_jurisdiction_id)"
      );
      expect(subJurisdictionCleanup).toContain(
        "NOT EXISTS (SELECT 1 FROM list_types_sub_jurisdictions ref WHERE ref.sub_jurisdiction_id = parked.sub_jurisdiction_id)"
      );
      expect(jurisdictionCleanup).toContain("NOT EXISTS (SELECT 1 FROM sub_jurisdiction ref WHERE ref.jurisdiction_id = parked.jurisdiction_id)");
      expect(regionCleanup).toContain("NOT EXISTS (SELECT 1 FROM location_region ref WHERE ref.region_id = parked.region_id)");
      for (const cleanup of [subJurisdictionCleanup, jurisdictionCleanup, regionCleanup]) {
        expect(cleanup).not.toContain("LIKE");
      }
      expect(sql.indexOf(subJurisdictionCleanup)).toBeLessThan(sql.indexOf(jurisdictionCleanup));
      expect(sql.indexOf(jurisdictionCleanup)).toBeLessThan(sql.indexOf(regionCleanup));
    });

    it("should order capture, park, upsert, relink and cleanup", () => {
      const sql = generate();
      const order = [
        "INSERT INTO sub_jurisdiction_realign",
        "UPDATE region SET\n  name = '__realign_'",
        "UPDATE sub_jurisdiction SET\n  name = '__realign_'",
        "INSERT INTO region (",
        "INSERT INTO sub_jurisdiction (",
        "INSERT INTO location_region (location_id, region_id)",
        "UPDATE sub_jurisdiction ref",
        "INSERT INTO location_sub_jurisdiction (location_id, sub_jurisdiction_id)",
        "DELETE FROM list_types_sub_jurisdictions ref",
        "DELETE FROM sub_jurisdiction parked",
        "DELETE FROM region parked",
        "INSERT INTO list_types ("
      ];
      const positions = order.map((marker) => sql.indexOf(marker));

      expect(positions.every((p) => p >= 0)).toBe(true);
      expect(positions).toEqual([...positions].sort((a, b) => a - b));
    });
  });

  describe("list type sub-jurisdiction reconciliation", () => {
    it("should delete mappings not in the seed data after the mapping inserts and before the soft-delete", () => {
      const sql = generate();
      const reconciliation = statementStartingWith(sql, RECONCILIATION_DELETE);

      expect(sql.lastIndexOf(MAPPING_INSERT)).toBeLessThan(sql.indexOf(reconciliation));
      expect(sql.indexOf(reconciliation)).toBeLessThan(sql.indexOf("UPDATE list_types SET deleted_at"));
    });

    it("should list every seed pair in its VALUES", () => {
      const reconciliation = statementStartingWith(generate(), RECONCILIATION_DELETE);

      expect(reconciliation).toContain(
        "(VALUES\n    ('ET_DAILY_LIST', 3),\n    ('ET_FORTNIGHTLY_PRESS_LIST', 3),\n    ('ET_FORTNIGHTLY_PRESS_LIST', 4),\n    ('FLAT_FILE_ONLY_LIST', 4)\n    ) AS seed(name, sub_jurisdiction_id)"
      );
      expect(reconciliation).toContain("WHERE seed.name = lt.name AND seed.sub_jurisdiction_id = ltsj.sub_jurisdiction_id");
    });

    it("should only touch seeded list types and seeded sub-jurisdictions", () => {
      const reconciliation = statementStartingWith(generate(), RECONCILIATION_DELETE);

      expect(reconciliation).toContain("AND lt.name IN ('ET_DAILY_LIST', 'ET_FORTNIGHTLY_PRESS_LIST', 'FLAT_FILE_ONLY_LIST')");
      expect(reconciliation).toContain("AND ltsj.sub_jurisdiction_id IN (3, 4)");
      expect(reconciliation).toContain("AND NOT EXISTS (");
    });

    it("should never name TEST_ or E2E_ list types or use LIKE", () => {
      const reconciliation = statementStartingWith(generate(), RECONCILIATION_DELETE);

      expect(reconciliation).not.toContain("TEST_");
      expect(reconciliation).not.toContain("E2E_");
      expect(reconciliation).not.toContain("LIKE");
    });
  });
});

function statements(sql: string): string[] {
  return sql.split("\n\n").map((s) => s.trim());
}

function statementStartingWith(sql: string, prefix: string): string {
  const start = sql.indexOf(prefix);
  expect(start).toBeGreaterThanOrEqual(0);
  return sql.slice(start, sql.indexOf(";", start) + 1);
}
