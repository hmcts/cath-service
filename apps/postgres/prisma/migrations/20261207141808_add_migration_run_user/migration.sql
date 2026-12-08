-- CreateTable
CREATE TABLE "migration_run_user" (
    "id" UUID NOT NULL,
    "run_id" UUID NOT NULL,
    "og_user_id" VARCHAR(255) NOT NULL,
    "ai_user_id" VARCHAR(255),
    "user_provenance" VARCHAR(50),
    "role" VARCHAR(50),
    "outcome" VARCHAR(20) NOT NULL,
    "reason" VARCHAR(50),
    "differing_fields" TEXT[],
    "subscriptions_added" INTEGER NOT NULL DEFAULT 0,
    "subscriptions_in_ai" INTEGER NOT NULL DEFAULT 0,
    "subscriptions_skipped" INTEGER NOT NULL DEFAULT 0,
    "subscriptions_failed" INTEGER NOT NULL DEFAULT 0,
    "list_types_added" TEXT[],
    "list_languages_added" TEXT[],
    "list_types_failed" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "migration_run_user_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "migration_run_user_run_id_created_at_idx" ON "migration_run_user"("run_id", "created_at");

-- AddForeignKey
ALTER TABLE "migration_run_user" ADD CONSTRAINT "migration_run_user_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "migration_run"("run_id") ON DELETE CASCADE ON UPDATE CASCADE;
