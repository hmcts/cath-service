-- AlterTable
ALTER TABLE "migration_run" ADD COLUMN     "trigger_type" VARCHAR(20) NOT NULL DEFAULT 'MANUAL',
ALTER COLUMN "started_by_user_id" DROP NOT NULL,
ALTER COLUMN "started_by_email" DROP NOT NULL,
ALTER COLUMN "started_by_role" DROP NOT NULL,
ALTER COLUMN "started_by_provenance" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "migration_run_area_mode_status_started_at_idx" ON "migration_run"("area", "mode", "status", "started_at");
