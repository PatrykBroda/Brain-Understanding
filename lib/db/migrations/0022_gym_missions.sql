-- Gym missions (Dec 2026). Additive + idempotent: four new tables and their indexes, nothing existing is
-- changed or dropped. Safe to run twice. Same names as lib/db/src/schema/gymMissions.ts, so `pnpm --filter db push`
-- sees no diff after this has run (and vice versa); constraint names are spelled out to match drizzle's.
CREATE TABLE IF NOT EXISTS "gym_missions" (
  "id" serial PRIMARY KEY,
  "gym_id" integer NOT NULL CONSTRAINT "gym_missions_gym_id_gym_clubs_id_fk" REFERENCES "gym_clubs"("id") ON DELETE CASCADE,
  "title" text NOT NULL,
  "detail" text NOT NULL DEFAULT '',
  "category" text NOT NULL DEFAULT 'train',
  "suggested_days" text NOT NULL DEFAULT '',
  "start_date" date NOT NULL,
  "end_date" date,
  "recurring_weekly" boolean NOT NULL DEFAULT false,
  "audience" text NOT NULL DEFAULT 'all',
  "archived_at" timestamptz,
  "created_by_user_id" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "gym_missions_gym_archived_idx" ON "gym_missions" ("gym_id", "archived_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "gym_mission_targets" (
  "mission_id" integer NOT NULL CONSTRAINT "gym_mission_targets_mission_id_gym_missions_id_fk" REFERENCES "gym_missions"("id") ON DELETE CASCADE,
  "fighter_id" integer NOT NULL CONSTRAINT "gym_mission_targets_fighter_id_fighters_id_fk" REFERENCES "fighters"("id") ON DELETE CASCADE,
  CONSTRAINT "gym_mission_targets_pk" PRIMARY KEY ("mission_id", "fighter_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "gym_mission_completions" (
  "id" serial PRIMARY KEY,
  "mission_id" integer NOT NULL CONSTRAINT "gym_mission_completions_mission_id_gym_missions_id_fk" REFERENCES "gym_missions"("id") ON DELETE CASCADE,
  "fighter_id" integer NOT NULL CONSTRAINT "gym_mission_completions_fighter_id_fighters_id_fk" REFERENCES "fighters"("id") ON DELETE CASCADE,
  "occurrence_date" date NOT NULL,
  "completed_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "gym_mission_completions_uq" ON "gym_mission_completions" ("mission_id", "fighter_id", "occurrence_date");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "gym_mission_completions_fighter_idx" ON "gym_mission_completions" ("fighter_id", "completed_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "gym_mission_settings" (
  "gym_id" integer PRIMARY KEY CONSTRAINT "gym_mission_settings_gym_id_gym_clubs_id_fk" REFERENCES "gym_clubs"("id") ON DELETE CASCADE,
  "include_ai_plan" boolean NOT NULL DEFAULT true,
  "count_in_leaderboard" boolean NOT NULL DEFAULT true,
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
