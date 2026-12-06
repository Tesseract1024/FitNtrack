-- Add user preferences JSONB column for theme, notification, and coaching settings
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "preferences" JSONB NOT NULL DEFAULT '{}'::jsonb;
