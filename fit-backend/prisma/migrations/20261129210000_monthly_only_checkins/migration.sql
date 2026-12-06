-- Convert any existing WEEKLY check-in templates to MONTHLY and remove weekly Sunday review fields
UPDATE "checkin_templates"
SET "due_day_of_month" = COALESCE("due_day_of_month", 1)
WHERE "frequency"::text = 'WEEKLY';

ALTER TABLE "checkin_templates" DROP COLUMN IF EXISTS "due_weekday";

CREATE TYPE "CheckinFrequency_new" AS ENUM ('MONTHLY');
ALTER TABLE "checkin_templates" ALTER COLUMN "frequency" DROP DEFAULT;
ALTER TABLE "checkin_templates"
  ALTER COLUMN "frequency" TYPE "CheckinFrequency_new"
  USING ('MONTHLY'::"CheckinFrequency_new");
ALTER TYPE "CheckinFrequency" RENAME TO "CheckinFrequency_old";
ALTER TYPE "CheckinFrequency_new" RENAME TO "CheckinFrequency";
DROP TYPE "CheckinFrequency_old";
ALTER TABLE "checkin_templates" ALTER COLUMN "frequency" SET DEFAULT 'MONTHLY';
