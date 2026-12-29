-- CreateTable
CREATE TABLE "migration_record_note" (
    "note_id" UUID NOT NULL,
    "run_id" UUID NOT NULL,
    "record_type" VARCHAR(30) NOT NULL,
    "source_id" VARCHAR(255) NOT NULL,
    "kind" VARCHAR(20) NOT NULL,
    "reason" VARCHAR(50) NOT NULL,
    "detail" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "migration_record_note_pkey" PRIMARY KEY ("note_id")
);

-- CreateIndex
CREATE INDEX "migration_record_note_run_id_kind_reason_created_at_idx" ON "migration_record_note"("run_id", "kind", "reason", "created_at");

-- AddForeignKey
ALTER TABLE "migration_record_note" ADD CONSTRAINT "migration_record_note_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "migration_run"("run_id") ON DELETE CASCADE ON UPDATE CASCADE;
