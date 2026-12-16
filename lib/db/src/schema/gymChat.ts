import { pgTable, serial, integer, text, timestamp, index } from "drizzle-orm/pg-core";
import { gymClubsTable } from "./gymClubs";
import { fightersTable } from "./fighters";

/**
 * Gym-wide chat room. One row per message. Read/post are limited to the gym's members at the route
 * layer; `text` is plain text only (clients must never render it as HTML).
 */
export const gymChatMessagesTable = pgTable(
  "gym_chat_messages",
  {
    id: serial("id").primaryKey(),
    gymId: integer("gym_id").notNull().references(() => gymClubsTable.id, { onDelete: "cascade" }),
    fighterId: integer("fighter_id").notNull().references(() => fightersTable.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    gymIdIdx: index("gym_chat_messages_gym_id_idx").on(t.gymId, t.id),
  }),
);

export type GymChatMessage = typeof gymChatMessagesTable.$inferSelect;
