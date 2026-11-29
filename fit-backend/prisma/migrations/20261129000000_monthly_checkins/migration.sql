-- Replace CheckinFrequency DAILY with MONTHLY and add due_day_of_month
ALTER TABLE "checkin_templates" ADD COLUMN IF NOT EXISTS "due_day_of_month" INTEGER;

-- Upgrade the default seeded daily check-in template cleanly
UPDATE "checkin_templates"
SET "name" = 'Monthly check-in',
    "description" = 'Monthly accountability and progress check-in.',
    "due_day_of_month" = 1
WHERE "is_default" = true AND "frequency"::text = 'DAILY';

CREATE TYPE "CheckinFrequency_new" AS ENUM ('MONTHLY', 'WEEKLY');

ALTER TABLE "checkin_templates" ALTER COLUMN "frequency" DROP DEFAULT;

ALTER TABLE "checkin_templates"
  ALTER COLUMN "frequency" TYPE "CheckinFrequency_new"
  USING (
    CASE
      WHEN "frequency"::text = 'DAILY' THEN 'MONTHLY'::"CheckinFrequency_new"
      ELSE "frequency"::text::"CheckinFrequency_new"
    END
  );

ALTER TABLE "checkin_templates" ALTER COLUMN "frequency" SET DEFAULT 'MONTHLY';

DROP TYPE "CheckinFrequency";

ALTER TYPE "CheckinFrequency_new" RENAME TO "CheckinFrequency";
