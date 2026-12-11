-- AlterTable
ALTER TABLE "migration_run" ADD COLUMN     "source_summary" JSONB;

-- CreateIndex
CREATE INDEX "artefact_location_id_list_type_id_content_date_idx" ON "artefact"("location_id", "list_type_id", "content_date");
