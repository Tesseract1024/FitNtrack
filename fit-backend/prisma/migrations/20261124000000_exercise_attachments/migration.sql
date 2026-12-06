-- Exercises can carry a workout guide file (PDF / Excel / CSV) instead of, or as
-- well as, a YouTube video. The file lives in the private storage bucket; only
-- its path and display details are kept here.
ALTER TABLE "exercises"
  ADD COLUMN "attachment_path" TEXT,
  ADD COLUMN "attachment_name" TEXT,
  ADD COLUMN "attachment_mime" TEXT,
  ADD COLUMN "attachment_size" INTEGER;
