-- CreateEnum
CREATE TYPE "PainTiming" AS ENUM ('DURING_WORKOUT', 'AFTER_WORKOUT', 'GENERAL');

-- CreateEnum
CREATE TYPE "PainStatus" AS ENUM ('ACTIVE', 'RESOLVED');

-- AlterTable
ALTER TABLE "client_profiles" ADD COLUMN     "target_date" DATE;

-- CreateTable
CREATE TABLE "pain_reports" (
    "id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "session_id" UUID,
    "exercise_id" UUID,
    "reported_date" DATE NOT NULL,
    "body_area" VARCHAR(80) NOT NULL,
    "severity" INTEGER NOT NULL,
    "timing" "PainTiming" NOT NULL DEFAULT 'DURING_WORKOUT',
    "notes" TEXT,
    "status" "PainStatus" NOT NULL DEFAULT 'ACTIVE',
    "coach_response" TEXT,
    "responded_at" TIMESTAMP(3),
    "responded_by_id" UUID,
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pain_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pain_reports_client_id_reported_date_idx" ON "pain_reports"("client_id", "reported_date");

-- CreateIndex
CREATE INDEX "pain_reports_client_id_status_idx" ON "pain_reports"("client_id", "status");

-- CreateIndex
CREATE INDEX "pain_reports_session_id_idx" ON "pain_reports"("session_id");

-- AddForeignKey
ALTER TABLE "pain_reports" ADD CONSTRAINT "pain_reports_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pain_reports" ADD CONSTRAINT "pain_reports_responded_by_id_fkey" FOREIGN KEY ("responded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pain_reports" ADD CONSTRAINT "pain_reports_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "workout_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pain_reports" ADD CONSTRAINT "pain_reports_exercise_id_fkey" FOREIGN KEY ("exercise_id") REFERENCES "exercises"("id") ON DELETE SET NULL ON UPDATE CASCADE;
