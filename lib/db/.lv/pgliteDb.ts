// LOCAL verification only (not part of the repo change): in-memory Postgres (pglite) standing in for DATABASE_URL.
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { createRequire } from "node:module";
import * as schema from "../src/schema";

const require = createRequire(new URL("../package.json", import.meta.url));
const { pushSchema } = require("drizzle-kit/api") as typeof import("drizzle-kit/api");

const client = new PGlite();
export const db = drizzle(client, { schema });
export const pool = { query: (...a: unknown[]) => (client.query as any)(...a), end: async () => {} };
const { apply } = await pushSchema(schema as any, db as any);
await apply();
export * from "../src/schema";
