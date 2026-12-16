import { sql } from "drizzle-orm";
import { pgTable, serial, text, boolean, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

/**
 * A gym / club. Fighters join with the gym's `code` (fighters.gym_id, one gym per fighter).
 * Branding (colours, tagline, logo) is shown on the fighter card and the gym page.
 *
 * The logo bytes live in this table (base64) for the same reason hero images do: the API runs on
 * autoscale instances with ephemeral disks. `logoUpdatedAt` is the cache-buster; null = no logo
 * (clients then render the text wordmark built from `name`).
 */
export const gymClubsTable = pgTable(
  "gym_clubs",
  {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  // URL-safe unique identifier, e.g. "carlson-gracie-thalang-phuket".
  slug: text("slug").notNull(),
  // Unique join code, stored normalised (upper-case, no spaces/dashes), e.g. "CGTP7K2M9Q".
  code: text("code").notNull(),
  tagline: text("tagline").notNull().default(""),
  // Free-text "Thalang, Phuket, Thailand".
  location: text("location").notNull().default(""),
  // "#RRGGBB". Validated at the route; defaults are a neutral dark theme.
  primaryColor: text("primary_color").notNull().default("#D93A2B"),
  accentColor: text("accent_color").notNull().default("#FFFFFF"),
  logoMime: text("logo_mime"),
  logoBase64: text("logo_base64"),
  logoUpdatedAt: timestamp("logo_updated_at", { withTimezone: true }),
  // The gym's admin. A site admin (users.is_admin) can manage every gym too.
  ownerUserId: text("owner_user_id").references(() => usersTable.id, { onDelete: "set null" }),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
  },
  (t) => ({
    slugUq: uniqueIndex("gym_clubs_slug_unique").on(t.slug),
    codeUq: uniqueIndex("gym_clubs_code_unique").on(t.code),
    // One owned gym per user (NULL owners are distinct, so ownerless gyms are fine).
    ownerUq: uniqueIndex("gym_clubs_owner_unique").on(t.ownerUserId),
    // Names are unique case-insensitively and trimmed, in any script.
    nameUq: uniqueIndex("gym_clubs_name_lower_unique").on(sql`lower(btrim(${t.name}))`),
  }),
);

export type GymClub = typeof gymClubsTable.$inferSelect;
export type GymMemberCount = { gymId: number; members: number };
