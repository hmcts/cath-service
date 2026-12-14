-- CreateEnum
CREATE TYPE "TestDataCleanupStatus" AS ENUM ('PENDING_APPROVAL', 'REJECTED', 'RUNNING', 'COMPLETED', 'COMPLETED_WITH_ERRORS');

-- CreateTable
CREATE TABLE "test_data_cleanup_request" (
    "id" UUID NOT NULL,
    "prefix" VARCHAR(100) NOT NULL,
    "data_types" TEXT[],
    "created_from" DATE,
    "created_to" DATE,
    "source_systems" TEXT[],
    "preview_counts" JSONB NOT NULL,
    "deleted_counts" JSONB,
    "failures" JSONB,
    "status" "TestDataCleanupStatus" NOT NULL DEFAULT 'PENDING_APPROVAL',
    "requested_by_id" TEXT NOT NULL,
    "requested_by_email" TEXT NOT NULL,
    "requested_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_by_id" TEXT,
    "decided_by_email" TEXT,
    "decided_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "test_data_cleanup_request_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "test_data_cleanup_request_status_idx" ON "test_data_cleanup_request"("status");

-- CreateIndex
CREATE INDEX "test_data_cleanup_request_requested_at_idx" ON "test_data_cleanup_request"("requested_at");
