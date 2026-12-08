-- CreateTable
CREATE TABLE "migration_run_skip" (
    "run_id" UUID NOT NULL,
    "record_type" VARCHAR(30) NOT NULL,
    "reason" VARCHAR(50) NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "migration_run_skip_pkey" PRIMARY KEY ("run_id","record_type","reason")
);

-- AddForeignKey
ALTER TABLE "migration_run_skip" ADD CONSTRAINT "migration_run_skip_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "migration_run"("run_id") ON DELETE CASCADE ON UPDATE CASCADE;
