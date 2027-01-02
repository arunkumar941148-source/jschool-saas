-- CreateEnum
CREATE TYPE "PraiseVisibility" AS ENUM ('PRIVATE', 'PARENT_SCOPED', 'STAFF_WALL', 'CAMPUS_WALL', 'HALL_OF_FAME');

-- AlterTable
ALTER TABLE "praises"
ADD COLUMN "visibility" "PraiseVisibility" NOT NULL DEFAULT 'PARENT_SCOPED',
ADD COLUMN "revoked_at" TIMESTAMP(3),
ADD COLUMN "clap_count" INTEGER NOT NULL DEFAULT 0;

-- Backfill existing teacher praises to STAFF_WALL for Keka-style defaults
UPDATE "praises" SET "visibility" = 'STAFF_WALL' WHERE "recipient_type" = 'TEACHER';

-- CreateIndex
CREATE INDEX "praises_school_id_visibility_created_at_idx" ON "praises"("school_id", "visibility", "created_at" DESC);
