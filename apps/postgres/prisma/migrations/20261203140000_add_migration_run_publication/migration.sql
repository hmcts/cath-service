-- CreateTable
CREATE TABLE "migration_run_publication" (
    "run_id" UUID NOT NULL,
    "artefact_id" VARCHAR(255) NOT NULL,
    "location_id" INTEGER NOT NULL,
    "list_type_name" VARCHAR(1000) NOT NULL,
    "provenance" VARCHAR(50) NOT NULL,
    "type" VARCHAR(50) NOT NULL,
    "sensitivity" VARCHAR(50) NOT NULL,
    "language" VARCHAR(50) NOT NULL,
    "is_flat_file" BOOLEAN NOT NULL,
    "content_date" TIMESTAMP(3) NOT NULL,
    "display_from" TIMESTAMP(3),
    "display_to" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "migration_run_publication_pkey" PRIMARY KEY ("run_id","artefact_id")
);

-- CreateIndex
CREATE INDEX "migration_run_publication_run_id_location_id_idx" ON "migration_run_publication"("run_id", "location_id");

-- AddForeignKey
ALTER TABLE "migration_run_publication" ADD CONSTRAINT "migration_run_publication_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "migration_run"("run_id") ON DELETE CASCADE ON UPDATE CASCADE;
