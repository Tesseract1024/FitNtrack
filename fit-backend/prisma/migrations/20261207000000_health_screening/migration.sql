-- Create ScreeningStatus enum and health_screenings table (non-destructive)
CREATE TYPE "ScreeningStatus" AS ENUM (
  'PENDING',
  'NEEDS_FOLLOW_UP',
  'AWAITING_MEDICAL_CLEARANCE',
  'CLEARED',
  'DECLINED'
);

CREATE TABLE "health_screenings" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "client_id" UUID NOT NULL,
  "form_version" VARCHAR(20) NOT NULL DEFAULT '1.0',
  "q1_heart_problems" BOOLEAN NOT NULL,
  "q2_chest_pain" BOOLEAN NOT NULL,
  "q3_dizziness_fainting" BOOLEAN NOT NULL,
  "q4_joint_muscle_back" BOOLEAN NOT NULL,
  "q5_health_condition" BOOLEAN NOT NULL,
  "q6_medication" BOOLEAN NOT NULL,
  "q7_recent_surgery_injury" BOOLEAN NOT NULL,
  "current_injuries_discomfort" TEXT,
  "additional_notes" TEXT,
  "confirm_honest_answers" BOOLEAN NOT NULL,
  "confirm_injury_risk" BOOLEAN NOT NULL,
  "confirm_inform_coach" BOOLEAN NOT NULL,
  "agreed" BOOLEAN NOT NULL,
  "status" "ScreeningStatus" NOT NULL DEFAULT 'PENDING',
  "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewed_by_id" UUID,
  "reviewed_at" TIMESTAMP(3),
  "coach_review_notes" TEXT,
  "medical_clearance_required" BOOLEAN NOT NULL DEFAULT false,
  "medical_clearance_received" BOOLEAN NOT NULL DEFAULT false,
  "medical_clearance_notes" TEXT,
  "medical_clearance_date" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "health_screenings_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "health_screenings_client_id_created_at_idx" ON "health_screenings"("client_id", "created_at");
CREATE INDEX "health_screenings_status_idx" ON "health_screenings"("status");

ALTER TABLE "health_screenings"
  ADD CONSTRAINT "health_screenings_client_id_fkey"
  FOREIGN KEY ("client_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "health_screenings"
  ADD CONSTRAINT "health_screenings_reviewed_by_id_fkey"
  FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
