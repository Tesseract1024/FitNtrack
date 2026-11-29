-- Deactivate any legacy weekly check-in templates and delete ones with no submissions
UPDATE "checkin_templates"
SET "is_active" = false, "is_default" = false
WHERE "name" ILIKE '%weekly%';

DELETE FROM "checkin_templates" t
WHERE t."name" ILIKE '%weekly%'
  AND NOT EXISTS (
    SELECT 1 FROM "checkin_submissions" s WHERE s."template_id" = t."id"
  );
