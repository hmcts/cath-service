-- CreateTable
CREATE TABLE "location_migration_run" (
    "id" UUID NOT NULL,
    "is_dry_run" BOOLEAN NOT NULL,
    "status" VARCHAR(20) NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),
    "started_by_user_id" VARCHAR(255) NOT NULL,
    "started_by_email" VARCHAR(255) NOT NULL,
    "dry_run_id" UUID,
    "failure_reason" VARCHAR(50),
    "og_location_count" INTEGER,
    "ai_location_count" INTEGER,
    "added_count" INTEGER,
    "changed_count" INTEGER,
    "id_changed_count" INTEGER,
    "removed_count" INTEGER,
    "unchanged_count" INTEGER,
    "not_removed_count" INTEGER,
    "blocking_issue_count" INTEGER,
    "dependent_counts" JSONB,
    "not_removed" JSONB,
    "plan_hash" CHAR(64),
    "excel_file" BYTEA,

    CONSTRAINT "location_migration_run_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "location_migration_run_started_at_idx" ON "location_migration_run"("started_at");


-- Only one run may be in progress at a time
CREATE UNIQUE INDEX "location_migration_run_single_in_progress" ON "location_migration_run" ((true)) WHERE "status" = 'IN_PROGRESS';
