-- Speed: indexes for per-fighter / per-conversation lookups that the coach chat, Today and
-- history screens run on every request. Additive only (CREATE INDEX IF NOT EXISTS): no table
-- rewrite, no data change, safe to re-run. Not applied automatically.
-- On a large live table, run the statements one at a time with CREATE INDEX CONCURRENTLY instead.
CREATE INDEX IF NOT EXISTS "athlete_facts_fighter_status_idx"
  ON "athlete_facts" USING btree ("fighter_id", "status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "conversations_fighter_idx"
  ON "conversations" USING btree ("fighter_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "attachments_conversation_idx"
  ON "attachments" USING btree ("conversation_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "calibrations_fighter_created_idx"
  ON "calibrations" USING btree ("fighter_id", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "competitions_fighter_status_idx"
  ON "competitions" USING btree ("fighter_id", "status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "video_analyses_fighter_created_idx"
  ON "video_analyses" USING btree ("fighter_id", "created_at");
