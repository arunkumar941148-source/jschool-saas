-- CreateEnum
CREATE TYPE "RequestStatus" AS ENUM ('OPEN', 'IN_REVIEW', 'RESOLVED');

-- CreateEnum
CREATE TYPE "RequestCategory" AS ENUM ('LEAVE', 'COMPLAINT', 'SUGGESTION', 'DOCUMENT_REQUEST', 'OTHER');

-- AlterTable
ALTER TABLE "notices" ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
UPDATE "notices" SET "updated_at" = "published_at";

-- CreateTable
CREATE TABLE "school_requests" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "raised_by_id" UUID NOT NULL,
    "raised_by_role" TEXT NOT NULL,
    "student_id" UUID,
    "category" "RequestCategory" NOT NULL DEFAULT 'COMPLAINT',
    "subject" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" "RequestStatus" NOT NULL DEFAULT 'OPEN',
    "reply_note" TEXT,
    "resolved_by" UUID,
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "school_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "school_requests_school_id_status_idx" ON "school_requests"("school_id", "status");

-- CreateIndex
CREATE INDEX "school_requests_school_id_raised_by_id_idx" ON "school_requests"("school_id", "raised_by_id");

-- AddForeignKey
ALTER TABLE "school_requests" ADD CONSTRAINT "school_requests_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_requests" ADD CONSTRAINT "school_requests_raised_by_id_fkey" FOREIGN KEY ("raised_by_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_requests" ADD CONSTRAINT "school_requests_resolved_by_fkey" FOREIGN KEY ("resolved_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_requests" ADD CONSTRAINT "school_requests_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE SET NULL ON UPDATE CASCADE;
