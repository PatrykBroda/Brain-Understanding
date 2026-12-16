-- Any user can create a gym (Dec 2026). Additive + idempotent: two unique indexes, no data changed or dropped.
-- One owned gym per user; gym names unique case-insensitively (trimmed).
CREATE UNIQUE INDEX IF NOT EXISTS "gym_clubs_owner_unique" ON "gym_clubs" ("owner_user_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "gym_clubs_name_lower_unique" ON "gym_clubs" (lower(btrim("name")));
