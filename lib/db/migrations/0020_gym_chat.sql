-- Gym chat (Dec 2026). Additive + idempotent: one new table, nothing existing is changed.
CREATE TABLE IF NOT EXISTS "gym_chat_messages" (
  "id" serial PRIMARY KEY,
  "gym_id" integer NOT NULL REFERENCES "gym_clubs"("id") ON DELETE CASCADE,
  "fighter_id" integer NOT NULL REFERENCES "fighters"("id") ON DELETE CASCADE,
  "text" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "gym_chat_messages_gym_id_idx" ON "gym_chat_messages" ("gym_id", "id");
