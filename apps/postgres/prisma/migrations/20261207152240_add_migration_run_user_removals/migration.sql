-- AlterTable
ALTER TABLE "migration_run_user" ADD COLUMN     "list_languages_removed" TEXT[],
ADD COLUMN     "list_types_removed" TEXT[],
ADD COLUMN     "subscriptions_removed" INTEGER NOT NULL DEFAULT 0;
