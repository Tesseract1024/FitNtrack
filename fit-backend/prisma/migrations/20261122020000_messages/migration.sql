-- Coach <-> client messages (one thread per client). Text is UTF-8, so emojis are stored as typed.
CREATE TABLE "messages" (
    "id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "sender_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "read_by_client_at" TIMESTAMP(3),
    "read_by_coach_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "messages_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "messages_client_id_created_at_idx" ON "messages"("client_id", "created_at");
CREATE INDEX "messages_read_by_coach_at_idx" ON "messages"("read_by_coach_at");

ALTER TABLE "messages" ADD CONSTRAINT "messages_client_id_fkey"
    FOREIGN KEY ("client_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "messages" ADD CONSTRAINT "messages_sender_id_fkey"
    FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
