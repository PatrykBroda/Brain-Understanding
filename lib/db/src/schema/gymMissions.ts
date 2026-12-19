import { pgTable, serial, integer, text, boolean, date, timestamp, index, uniqueIndex, primaryKey } from "drizzle-orm/pg-core";
import { gymClubsTable } from "./gymClubs";
import { fightersTable } from "./fighters";

/**
 * Gym missions (Dec 2026): weekly missions a gym owner (or site admin) sets for the gym's members.
 * Weeks are Monday-start UTC calendar days. Migration 0022_gym_missions.sql (additive, IF NOT EXISTS).
 */
export const GYM_MISSION_CATEGORIES = ["fix", "train", "technique", "regulate", "goal_step", "other"] as const;
export type GymMissionCategory = (typeof GYM_MISSION_CATEGORIES)[number];
export const GYM_MISSION_AUDIENCES = ["all", "selected"] as const;
export type GymMissionAudience = (typeof GYM_MISSION_AUDIENCES)[number];

export const gymMissionsTable = pgTable(
  "gym_missions",
  {
    id: serial("id").primaryKey(),
    gymId: integer("gym_id").notNull().references(() => gymClubsTable.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    detail: text("detail").notNull().default(""),
    category: text("category").notNull().default("train"),
    suggestedDays: text("suggested_days").notNull().default(""),
    // UTC calendar days ("YYYY-MM-DD"). start_date is always a Monday (normalised by the API).
    startDate: date("start_date", { mode: "string" }).notNull(),
    // Inclusive. Null = open-ended (recurring only; one-off missions always get an end).
    endDate: date("end_date", { mode: "string" }),
    recurringWeekly: boolean("recurring_weekly").notNull().default(false),
    audience: text("audience").notNull().default("all"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdByUserId: text("created_by_user_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    gymArchivedIdx: index("gym_missions_gym_archived_idx").on(t.gymId, t.archivedAt),
  }),
);

/** Targeted members, only used when audience = 'selected'. */
export const gymMissionTargetsTable = pgTable(
  "gym_mission_targets",
  {
    missionId: integer("mission_id").notNull().references(() => gymMissionsTable.id, { onDelete: "cascade" }),
    fighterId: integer("fighter_id").notNull().references(() => fightersTable.id, { onDelete: "cascade" }),
  },
  (t) => ({
    pk: primaryKey({ name: "gym_mission_targets_pk", columns: [t.missionId, t.fighterId] }),
  }),
);

/** One row per (mission, fighter, occurrence week). The unique index is the no-double-counting guarantee. */
export const gymMissionCompletionsTable = pgTable(
  "gym_mission_completions",
  {
    id: serial("id").primaryKey(),
    missionId: integer("mission_id").notNull().references(() => gymMissionsTable.id, { onDelete: "cascade" }),
    fighterId: integer("fighter_id").notNull().references(() => fightersTable.id, { onDelete: "cascade" }),
    // Monday (UTC) of the week the tick belongs to.
    occurrenceDate: date("occurrence_date", { mode: "string" }).notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    uq: uniqueIndex("gym_mission_completions_uq").on(t.missionId, t.fighterId, t.occurrenceDate),
    fighterIdx: index("gym_mission_completions_fighter_idx").on(t.fighterId, t.completedAt),
  }),
);

/** Per-gym switches. A missing row means the defaults (both true). */
export const gymMissionSettingsTable = pgTable("gym_mission_settings", {
  gymId: integer("gym_id")
    .primaryKey()
    .references(() => gymClubsTable.id, { onDelete: "cascade" }),
  includeAiPlan: boolean("include_ai_plan").notNull().default(true),
  countInLeaderboard: boolean("count_in_leaderboard").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export type GymMission = typeof gymMissionsTable.$inferSelect;
export type GymMissionCompletion = typeof gymMissionCompletionsTable.$inferSelect;
export type GymMissionSettings = typeof gymMissionSettingsTable.$inferSelect;
