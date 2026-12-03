-- Give two list types back the names OG CaTH and its source systems use. Renaming the rows in place keeps their ids,
-- so the artefacts and subscriptions that reference them stay attached; the deploy seed then finds them by name.
UPDATE "list_types" SET "name" = 'CROWN_ADVANCE_PDDA_LIST'
WHERE "name" = 'CROWN_ADVANCED_PDDA_LIST'
  AND NOT EXISTS (SELECT 1 FROM "list_types" WHERE "name" = 'CROWN_ADVANCE_PDDA_LIST');

UPDATE "list_types" SET "name" = 'INTERIM_APPLICATIONS_CHD_DAILY_CAUSE_LIST'
WHERE "name" = 'INTERIM_APPLICATIONS_DAILY_CAUSE_LIST'
  AND NOT EXISTS (SELECT 1 FROM "list_types" WHERE "name" = 'INTERIM_APPLICATIONS_CHD_DAILY_CAUSE_LIST');
