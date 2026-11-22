-- Read-only views so Supabase shows coaches and clients as two separate lists.
-- No data moves: everyone still lives in "users" (sign-in, tokens, "view as
-- client" and every link depend on that). These are filters on top of it.
--
-- * password_hash is never exposed.
-- * security_invoker: the view uses the caller's own permissions on "users".
-- * The public Supabase API roles (anon, authenticated) cannot read them.
-- * Removed accounts (deleted_at set) are not listed.
-- If a column is added to "users" later, recreate these views to show it.

CREATE VIEW "admins" WITH (security_invoker = true) AS
SELECT
    u."id",
    u."full_name",
    u."email",
    u."username",
    u."phone",
    u."status",
    u."timezone",
    u."last_login_at",
    u."created_at",
    u."updated_at"
FROM "users" u
WHERE u."role" = 'ADMIN' AND u."deleted_at" IS NULL;

CREATE VIEW "clients" WITH (security_invoker = true) AS
SELECT
    u."id",
    u."full_name",
    u."email",
    u."username",
    u."username_type",
    u."phone",
    u."status",
    u."using_default_password",
    u."timezone",
    p."goal",
    p."starting_weight_kg",
    p."goal_weight_kg",
    p."height_cm",
    p."experience_level",
    u."last_login_at",
    u."created_at",
    u."updated_at"
FROM "users" u
LEFT JOIN "client_profiles" p ON p."user_id" = u."id"
WHERE u."role" = 'CLIENT' AND u."deleted_at" IS NULL;

COMMENT ON VIEW "admins" IS 'Coaches (role ADMIN) from users. Read-only; edit through the app.';
COMMENT ON VIEW "clients" IS 'Clients (role CLIENT) from users + client_profiles. Read-only; edit through the app.';

-- Supabase's API roles exist on Supabase only; skip quietly elsewhere (local Postgres, tests).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON "admins", "clients" FROM anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL ON "admins", "clients" FROM authenticated';
  END IF;
END $$;
