-- Gyms (Dec 2026). Additive + idempotent: safe to run twice, no data is changed or dropped.
-- Legacy fighters.gym (free text) is untouched; gym_id is the new real membership link.
CREATE TABLE IF NOT EXISTS "gym_clubs" (
  "id" serial PRIMARY KEY,
  "name" text NOT NULL,
  "slug" text NOT NULL,
  "code" text NOT NULL,
  "tagline" text NOT NULL DEFAULT '',
  "location" text NOT NULL DEFAULT '',
  "primary_color" text NOT NULL DEFAULT '#D93A2B',
  "accent_color" text NOT NULL DEFAULT '#FFFFFF',
  "logo_mime" text,
  "logo_base64" text,
  "logo_updated_at" timestamptz,
  "owner_user_id" text REFERENCES "users"("id") ON DELETE SET NULL,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "gym_clubs_slug_unique" ON "gym_clubs" ("slug");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "gym_clubs_code_unique" ON "gym_clubs" ("code");
--> statement-breakpoint
ALTER TABLE "fighters" ADD COLUMN IF NOT EXISTS "gym_id" integer REFERENCES "gym_clubs"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "fighters" ADD COLUMN IF NOT EXISTS "gym_joined_at" timestamptz;
--> statement-breakpoint
ALTER TABLE "fighters" ADD COLUMN IF NOT EXISTS "gym_leaderboard_visible" boolean NOT NULL DEFAULT true;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fighters_gym_id_idx" ON "fighters" ("gym_id");
