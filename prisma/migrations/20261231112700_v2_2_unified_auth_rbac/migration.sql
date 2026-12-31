-- CreateEnum
CREATE TYPE "NoticeCategory" AS ENUM ('ROUTINE', 'EXECUTIVE');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "UserRole" ADD VALUE 'PARENT';
ALTER TYPE "UserRole" ADD VALUE 'STUDENT';

-- DropIndex
DROP INDEX "users_school_id_idx";

-- AlterTable
ALTER TABLE "notices" ADD COLUMN     "category" "NoticeCategory" NOT NULL DEFAULT 'ROUTINE',
ADD COLUMN     "created_by" UUID;

-- AlterTable
ALTER TABLE "students" ADD COLUMN     "user_id" UUID,
ALTER COLUMN "share_token" DROP NOT NULL;

-- AlterTable
ALTER TABLE "subjects" ADD COLUMN     "teacher_id" UUID;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "login_code" TEXT NOT NULL,
ADD COLUMN     "must_change_pin" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "token_version" INTEGER NOT NULL DEFAULT 1,
ALTER COLUMN "email" DROP NOT NULL,
ALTER COLUMN "phone" DROP NOT NULL;

-- CreateTable
CREATE TABLE "parent_students" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "parent_user_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "parent_students_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "login_code_counters" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "role" "UserRole" NOT NULL,
    "last_number" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "login_code_counters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pin_reset_audits" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "target_user_id" UUID NOT NULL,
    "actor_user_id" UUID NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pin_reset_audits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "parent_students_school_id_parent_user_id_idx" ON "parent_students"("school_id", "parent_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "parent_students_parent_user_id_student_id_key" ON "parent_students"("parent_user_id", "student_id");

-- CreateIndex
CREATE UNIQUE INDEX "login_code_counters_school_id_role_key" ON "login_code_counters"("school_id", "role");

-- CreateIndex
CREATE INDEX "pin_reset_audits_school_id_target_user_id_idx" ON "pin_reset_audits"("school_id", "target_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "students_user_id_key" ON "students"("user_id");

-- CreateIndex
CREATE INDEX "students_school_id_parent_phone_idx" ON "students"("school_id", "parent_phone");

-- CreateIndex
CREATE UNIQUE INDEX "users_login_code_key" ON "users"("login_code");

-- CreateIndex
CREATE INDEX "users_school_id_role_idx" ON "users"("school_id", "role");

-- AddForeignKey
ALTER TABLE "students" ADD CONSTRAINT "students_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subjects" ADD CONSTRAINT "subjects_teacher_id_fkey" FOREIGN KEY ("teacher_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notices" ADD CONSTRAINT "notices_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parent_students" ADD CONSTRAINT "parent_students_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parent_students" ADD CONSTRAINT "parent_students_parent_user_id_fkey" FOREIGN KEY ("parent_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parent_students" ADD CONSTRAINT "parent_students_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "login_code_counters" ADD CONSTRAINT "login_code_counters_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pin_reset_audits" ADD CONSTRAINT "pin_reset_audits_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pin_reset_audits" ADD CONSTRAINT "pin_reset_audits_target_user_id_fkey" FOREIGN KEY ("target_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pin_reset_audits" ADD CONSTRAINT "pin_reset_audits_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

