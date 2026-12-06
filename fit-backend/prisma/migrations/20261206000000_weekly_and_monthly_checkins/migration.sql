-- Add WEEKLY to CheckinFrequency enum and due_weekday column to checkin_templates
ALTER TYPE "CheckinFrequency" ADD VALUE IF NOT EXISTS 'WEEKLY';
ALTER TABLE "checkin_templates" ADD COLUMN IF NOT EXISTS "due_weekday" INTEGER;
