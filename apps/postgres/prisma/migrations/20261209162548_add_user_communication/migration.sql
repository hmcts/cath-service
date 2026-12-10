-- CreateTable
CREATE TABLE "user_communication" (
    "id" UUID NOT NULL,
    "communication_type" VARCHAR(20) NOT NULL,
    "message" TEXT NOT NULL,
    "welsh_message" TEXT,
    "user_roles" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "user_provenances" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "location_ids" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "sub_jurisdiction_ids" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_communication_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "user_communication_communication_type_idx" ON "user_communication"("communication_type");
