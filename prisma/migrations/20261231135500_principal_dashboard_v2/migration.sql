-- CreateEnum
CREATE TYPE "NoticePriority" AS ENUM ('INFO', 'IMPORTANT', 'URGENT');

-- CreateEnum
CREATE TYPE "NoticeAudience" AS ENUM ('ALL_SCHOOL', 'SPECIFIC_CLASS', 'STAFF_ONLY', 'SPECIFIC_STUDENT', 'SPECIFIC_PARENT');

-- CreateEnum
CREATE TYPE "PraiseRecipientType" AS ENUM ('STUDENT', 'TEACHER');

-- AlterTable
ALTER TABLE "notices" ADD COLUMN     "audience" "NoticeAudience" NOT NULL DEFAULT 'ALL_SCHOOL',
ADD COLUMN     "priority" "NoticePriority" NOT NULL DEFAULT 'INFO',
ADD COLUMN     "target_student_id" UUID,
ADD COLUMN     "target_user_id" UUID;

-- AlterTable
ALTER TABLE "students" ADD COLUMN     "is_permanently_rusticated" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "rusticated_from" DATE,
ADD COLUMN     "rusticated_to" DATE,
ADD COLUMN     "rustication_reason" TEXT;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "is_permanently_dismissed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "suspended_from" DATE,
ADD COLUMN     "suspended_to" DATE,
ADD COLUMN     "suspension_reason" TEXT;

-- CreateTable
CREATE TABLE "praises" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "recipient_type" "PraiseRecipientType" NOT NULL,
    "student_id" UUID,
    "user_id" UUID,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "given_by" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "praises_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "praises_school_id_student_id_idx" ON "praises"("school_id", "student_id");

-- CreateIndex
CREATE INDEX "praises_school_id_user_id_idx" ON "praises"("school_id", "user_id");

-- CreateIndex
CREATE INDEX "notices_school_id_audience_priority_idx" ON "notices"("school_id", "audience", "priority");

-- AddForeignKey
ALTER TABLE "notices" ADD CONSTRAINT "notices_target_student_id_fkey" FOREIGN KEY ("target_student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notices" ADD CONSTRAINT "notices_target_user_id_fkey" FOREIGN KEY ("target_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "praises" ADD CONSTRAINT "praises_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "praises" ADD CONSTRAINT "praises_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "praises" ADD CONSTRAINT "praises_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "praises" ADD CONSTRAINT "praises_given_by_fkey" FOREIGN KEY ("given_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

