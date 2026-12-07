import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrateDatabase } from "@/server/db/migrate";
import * as schema from "@/server/db/schema";
import type { Db } from "@/server/db/client";
import path from "node:path";

export async function memoryDb(): Promise<Db> {
  const db = drizzle(new PGlite("memory://"), { schema }) as unknown as Db;
  await migrateDatabase(db, path.join(import.meta.dirname, "..", "..", "drizzle"));
  return db;
}
