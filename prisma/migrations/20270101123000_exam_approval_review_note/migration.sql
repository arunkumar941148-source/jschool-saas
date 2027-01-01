-- AlterTable
ALTER TABLE "exams"
ADD COLUMN "review_note" TEXT,
ADD COLUMN "sent_back_at" TIMESTAMP(3);
