-- AlterTable
ALTER TABLE "audit_log" ALTER COLUMN "user_id" DROP NOT NULL,
ALTER COLUMN "user_email" DROP NOT NULL,
ALTER COLUMN "user_role" DROP NOT NULL,
ALTER COLUMN "user_provenance" DROP NOT NULL;
