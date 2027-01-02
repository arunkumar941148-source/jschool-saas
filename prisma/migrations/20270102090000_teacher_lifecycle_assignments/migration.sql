-- CreateEnum
CREATE TYPE "ClassTeacherAssignmentType" AS ENUM ('PERMANENT', 'TEMPORARY_ACTING');

-- CreateTable
CREATE TABLE "class_teacher_assignments" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "class_id" UUID NOT NULL,
    "teacher_id" UUID NOT NULL,
    "type" "ClassTeacherAssignmentType" NOT NULL DEFAULT 'PERMANENT',
    "from_date" DATE,
    "to_date" DATE,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "assigned_by" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "class_teacher_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subject_teacher_mappings" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "class_id" UUID NOT NULL,
    "subject_id" UUID NOT NULL,
    "teacher_id" UUID NOT NULL,
    "assigned_by" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subject_teacher_mappings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "class_teacher_assignments_school_id_class_id_is_active_idx"
    ON "class_teacher_assignments"("school_id", "class_id", "is_active");

CREATE INDEX "class_teacher_assignments_school_id_teacher_id_is_active_idx"
    ON "class_teacher_assignments"("school_id", "teacher_id", "is_active");

CREATE UNIQUE INDEX "uq_class_teacher_active_permanent_class"
    ON "class_teacher_assignments"("school_id", "class_id")
    WHERE "type" = 'PERMANENT' AND "is_active" = true;

CREATE UNIQUE INDEX "uq_class_teacher_active_permanent_teacher"
    ON "class_teacher_assignments"("school_id", "teacher_id")
    WHERE "type" = 'PERMANENT' AND "is_active" = true;

CREATE UNIQUE INDEX "subject_teacher_mappings_school_id_class_id_subject_id_teac_key"
    ON "subject_teacher_mappings"("school_id", "class_id", "subject_id", "teacher_id");

CREATE INDEX "subject_teacher_mappings_school_id_teacher_id_idx"
    ON "subject_teacher_mappings"("school_id", "teacher_id");

CREATE INDEX "subject_teacher_mappings_school_id_class_id_subject_id_idx"
    ON "subject_teacher_mappings"("school_id", "class_id", "subject_id");

-- AddForeignKey
ALTER TABLE "class_teacher_assignments"
    ADD CONSTRAINT "class_teacher_assignments_school_id_fkey"
    FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "class_teacher_assignments"
    ADD CONSTRAINT "class_teacher_assignments_class_id_fkey"
    FOREIGN KEY ("class_id") REFERENCES "classes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "class_teacher_assignments"
    ADD CONSTRAINT "class_teacher_assignments_teacher_id_fkey"
    FOREIGN KEY ("teacher_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "subject_teacher_mappings"
    ADD CONSTRAINT "subject_teacher_mappings_school_id_fkey"
    FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "subject_teacher_mappings"
    ADD CONSTRAINT "subject_teacher_mappings_class_id_fkey"
    FOREIGN KEY ("class_id") REFERENCES "classes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "subject_teacher_mappings"
    ADD CONSTRAINT "subject_teacher_mappings_subject_id_fkey"
    FOREIGN KEY ("subject_id") REFERENCES "subjects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "subject_teacher_mappings"
    ADD CONSTRAINT "subject_teacher_mappings_teacher_id_fkey"
    FOREIGN KEY ("teacher_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill permanent class teacher assignments safely (max 1 active permanent class per teacher)
WITH ranked_classes AS (
    SELECT
        c."id" AS class_id,
        c."school_id",
        c."class_teacher_id" AS teacher_id,
        COALESCE(
            (SELECT u."id" FROM "users" u WHERE u."school_id" = c."school_id" AND u."role" = 'SCHOOL_OWNER' ORDER BY u."created_at" ASC LIMIT 1),
            (SELECT u."id" FROM "users" u WHERE u."school_id" = c."school_id" AND u."role" = 'ADMIN_CLERK' ORDER BY u."created_at" ASC LIMIT 1),
            c."class_teacher_id"
        ) AS assigned_by,
        ROW_NUMBER() OVER (PARTITION BY c."school_id", c."class_teacher_id" ORDER BY c."name" ASC, c."section" ASC) AS rn
    FROM "classes" c
    WHERE c."class_teacher_id" IS NOT NULL
)
INSERT INTO "class_teacher_assignments" (
    "id", "school_id", "class_id", "teacher_id", "type", "is_active", "assigned_by", "created_at", "updated_at"
)
SELECT
    gen_random_uuid(),
    rc."school_id",
    rc."class_id",
    rc."teacher_id",
    'PERMANENT'::"ClassTeacherAssignmentType",
    true,
    rc."assigned_by",
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM ranked_classes rc
WHERE rc.rn = 1
ON CONFLICT DO NOTHING;

-- Backfill subject teacher mappings from legacy subjects.teacher_id
INSERT INTO "subject_teacher_mappings" (
    "id", "school_id", "class_id", "subject_id", "teacher_id", "assigned_by", "created_at"
)
SELECT
    gen_random_uuid(),
    s."school_id",
    s."class_id",
    s."id",
    s."teacher_id",
    COALESCE(
        (SELECT u."id" FROM "users" u WHERE u."school_id" = s."school_id" AND u."role" = 'SCHOOL_OWNER' ORDER BY u."created_at" ASC LIMIT 1),
        (SELECT u."id" FROM "users" u WHERE u."school_id" = s."school_id" AND u."role" = 'ADMIN_CLERK' ORDER BY u."created_at" ASC LIMIT 1),
        s."teacher_id"
    ),
    CURRENT_TIMESTAMP
FROM "subjects" s
WHERE s."teacher_id" IS NOT NULL
ON CONFLICT DO NOTHING;
