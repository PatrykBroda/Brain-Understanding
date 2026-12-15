/**
 * Seed gyms. Idempotent: running it again never changes an existing gym's code/branding/logo.
 * It only (a) creates the gym if missing and (b) links fighters whose LEGACY free-text `gym` clearly
 * names this gym and who are not in any gym yet (exact normalised match on `matchNames`).
 */
import { db, gymsTable, fightersTable, type Gym } from "@workspace/db";
import { and, eq, isNull, sql } from "drizzle-orm";
import { freshCode } from "./gymService";

export type GymSeed = {
  name: string;
  slug: string;
  codePrefix: string;
  tagline: string;
  location: string;
  primaryColor: string;
  accentColor: string;
  /** Lower-cased legacy free-text values that mean this gym. */
  matchNames: string[];
};

/**
 * Theme taken from the gym's photos: red mats, black walls/padding, white lettering.
 * No logo is bundled on purpose: the official Carlson Gracie crest / "CSI+" mark are theirs.
 * Clients render a text wordmark from the name until the gym uploads its own logo.
 */
export const CARLSON_GRACIE_THALANG: GymSeed = {
  name: "Carlson Gracie Thalang Phuket",
  slug: "carlson-gracie-thalang-phuket",
  codePrefix: "CGTP",
  tagline: "Carlson Gracie Jiu-Jitsu · Thalang, Phuket",
  location: "Thalang, Phuket, Thailand",
  primaryColor: "#D93A2B",
  accentColor: "#FFFFFF",
  matchNames: [
    "carlson gracie thalang phuket",
    "carlson gracie thalang",
    "carlson gracie phuket",
    "carlson gracie thalang phuket bjj",
  ],
};

export async function seedGym(seed: GymSeed): Promise<{ gym: Gym; created: boolean; linked: number }> {
  const [existing] = await db.select().from(gymsTable).where(eq(gymsTable.slug, seed.slug)).limit(1);
  let gym = existing;
  let created = false;
  if (!gym) {
    const code = await freshCode(seed.codePrefix);
    const [row] = await db
      .insert(gymsTable)
      .values({
        name: seed.name,
        slug: seed.slug,
        code,
        tagline: seed.tagline,
        location: seed.location,
        primaryColor: seed.primaryColor,
        accentColor: seed.accentColor,
      })
      .returning();
    gym = row!;
    created = true;
  }
  const linked = await db
    .update(fightersTable)
    .set({ gymId: gym.id, gymJoinedAt: new Date(), gym: gym.name })
    .where(
      and(
        isNull(fightersTable.gymId),
        sql`lower(trim(${fightersTable.gym})) in (${sql.join(seed.matchNames.map((n) => sql`${n}`), sql`, `)})`,
      ),
    )
    .returning({ id: fightersTable.id });
  return { gym, created, linked: linked.length };
}
