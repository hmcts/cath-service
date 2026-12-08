-- CreateIndex
CREATE INDEX "migration_failure_run_id_reason_created_at_idx" ON "migration_failure"("run_id", "reason", "created_at");
