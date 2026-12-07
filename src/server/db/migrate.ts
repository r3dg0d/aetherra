import "server-only";
import { desc, sql } from "drizzle-orm";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { bigint, pgSchema, text } from "drizzle-orm/pg-core";
import type { Db } from "./client";

const journal = pgSchema("drizzle").table("__drizzle_migrations", {
  hash: text("hash").notNull(),
  createdAt: bigint("created_at", { mode: "number" }),
});

export async function migrateDatabase(db: Db, migrationsFolder: string) {
  const migrations = readMigrationFiles({ migrationsFolder });

  await db.transaction(async (tx) => {
    // Stable Aetherra migration key shared by workers connected to this database.
    await tx.execute(sql`select pg_advisory_xact_lock(1095062600, 1296648018)`);
    await tx.execute(sql`create schema if not exists drizzle`);
    await tx.execute(sql`
      create table if not exists ${journal} (
        id serial primary key,
        hash text not null,
        created_at bigint
      )
    `);

    const [latest] = await tx.select({ createdAt: journal.createdAt })
      .from(journal).orderBy(desc(journal.createdAt)).limit(1);
    for (const migration of migrations) {
      if (latest && (latest.createdAt ?? 0) >= migration.folderMillis) continue;
      for (const statement of migration.sql) {
        await tx.execute(sql.raw(statement));
      }
      await tx.insert(journal).values({ hash: migration.hash, createdAt: migration.folderMillis });
    }
  }, { isolationLevel: "read committed" });
}
