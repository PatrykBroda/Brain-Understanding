import { pgTable, serial, integer, text, timestamp, index } from "drizzle-orm/pg-core";
import { fightersTable } from "./fighters";

export const conversationsTable = pgTable("conversations", {
  id: serial("id").primaryKey(),
  fighterId: integer("fighter_id")
    .notNull()
    .references(() => fightersTable.id, { onDelete: "cascade" }),
  aiProvider: text("ai_provider").notNull().default("claude"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  endedAt: timestamp("ended_at", { withTimezone: true }),
}, (t) => [index("conversations_fighter_idx").on(t.fighterId)]);

export type Conversation = typeof conversationsTable.$inferSelect;
export type AiProvider = "claude" | "openai";
