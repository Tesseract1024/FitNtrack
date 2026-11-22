-- Username login: the admin creates clients with a username and the default
-- password username@123; clients can switch their username to their email,
-- their mobile number or a custom name.

-- CreateEnum
CREATE TYPE "UsernameType" AS ENUM ('CUSTOM', 'EMAIL', 'PHONE');

-- AlterTable
ALTER TABLE "users"
  ADD COLUMN "username_type" "UsernameType" NOT NULL DEFAULT 'CUSTOM',
  ADD COLUMN "using_default_password" BOOLEAN NOT NULL DEFAULT false;

-- Invitation links are no longer used to join. Close any that are still open
-- so they cannot be accepted any more (rows are kept for the audit trail).
UPDATE "invitations" SET "expires_at" = now() WHERE "accepted_at" IS NULL AND "expires_at" > now();

-- Removed accounts give up their username so it can be reused.
UPDATE "users" SET "username" = NULL WHERE "deleted_at" IS NOT NULL;
