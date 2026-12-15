/**
 * Seed the Carlson Gracie Thalang Phuket gym and print its join code. Idempotent; needs DATABASE_URL.
 *   pnpm --filter @workspace/scripts exec tsx ../artifacts/api-server/src/seedGymCli.ts
 * (Not part of the server bundle: nothing imports this file.)
 */
import { pool } from "@workspace/db";
import { seedGym, CARLSON_GRACIE_THALANG } from "./lib/gymSeed";
import { formatGymCode } from "./lib/gymLogic";

const { gym, created, linked } = await seedGym(CARLSON_GRACIE_THALANG);
console.log(`${created ? "Created" : "Already exists:"} ${gym.name} (id ${gym.id})`);
console.log(`Join code: ${formatGymCode(gym.code)}   (type it as ${gym.code}; dashes/spaces/case are ignored)`);
console.log(`Legacy free-text members linked this run: ${linked}`);
await pool.end();
