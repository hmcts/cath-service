-- CreateTable
CREATE TABLE "migration_run" (
    "run_id" UUID NOT NULL,
    "area" VARCHAR(30) NOT NULL,
    "mode" VARCHAR(20) NOT NULL,
    "options" JSONB NOT NULL,
    "status" VARCHAR(30) NOT NULL,
    "failure_reason" VARCHAR(50),
    "active_lock" VARCHAR(30),
    "owner_pod" VARCHAR(255),
    "heartbeat_at" TIMESTAMP(3),
    "started_by_user_id" VARCHAR(255) NOT NULL,
    "started_by_email" VARCHAR(255) NOT NULL,
    "started_by_role" VARCHAR(50) NOT NULL,
    "started_by_provenance" VARCHAR(50) NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),

    CONSTRAINT "migration_run_pkey" PRIMARY KEY ("run_id")
);

-- CreateTable
CREATE TABLE "migration_run_tally" (
    "run_id" UUID NOT NULL,
    "record_type" VARCHAR(30) NOT NULL,
    "source_total" INTEGER,
    "migrated" INTEGER NOT NULL DEFAULT 0,
    "skipped" INTEGER NOT NULL DEFAULT 0,
    "failed" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "migration_run_tally_pkey" PRIMARY KEY ("run_id","record_type")
);

-- CreateTable
CREATE TABLE "migration_failure" (
    "failure_id" UUID NOT NULL,
    "run_id" UUID NOT NULL,
    "record_type" VARCHAR(30) NOT NULL,
    "source_id" VARCHAR(255) NOT NULL,
    "parent_source_id" VARCHAR(255),
    "reason" VARCHAR(50) NOT NULL,
    "detail" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "migration_failure_pkey" PRIMARY KEY ("failure_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "migration_run_active_lock_key" ON "migration_run"("active_lock");

-- CreateIndex
CREATE INDEX "migration_run_area_started_at_idx" ON "migration_run"("area", "started_at");

-- CreateIndex
CREATE INDEX "migration_failure_run_id_created_at_idx" ON "migration_failure"("run_id", "created_at");

-- AddForeignKey
ALTER TABLE "migration_run_tally" ADD CONSTRAINT "migration_run_tally_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "migration_run"("run_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "migration_failure" ADD CONSTRAINT "migration_failure_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "migration_run"("run_id") ON DELETE CASCADE ON UPDATE CASCADE;
