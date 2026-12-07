import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate as legacyMigrate } from "drizzle-orm/pglite/migrator";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/server/db/client";
import { migrateDatabase } from "@/server/db/migrate";
import * as schema from "@/server/db/schema";

const projectMigrations = path.join(import.meta.dirname, "..", "drizzle");

describe("startup migrations", () => {
  let client: PGlite;
  let db: Db;
  let scratch: string;

  beforeEach(async () => {
    scratch = await mkdtemp(path.join(tmpdir(), "aetherra-migrations-"));
    client = new PGlite("memory://");
    db = drizzle(client, { schema }) as unknown as Db;
  });

  afterEach(async () => {
    try {
      await client.close();
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  });

  async function journal() {
    const result = await client.query<{ hash: string; created_at: string }>(
      "select hash, created_at from drizzle.__drizzle_migrations order by created_at",
    );
    return result.rows.map(({ hash, created_at }) => ({ hash, created_at: Number(created_at) }));
  }

  it("uses the existing Drizzle journal and preserves queued events through upgrade and app rollback", async () => {
    const oldFolder = path.join(scratch, "legacy");
    await mkdir(path.join(oldFolder, "meta"), { recursive: true });
    const oldJournal = JSON.parse(await readFile(path.join(projectMigrations, "meta/_journal.json"), "utf8"));
    oldJournal.entries = oldJournal.entries.slice(0, 1);
    await writeFile(path.join(oldFolder, "meta/_journal.json"), JSON.stringify(oldJournal));
    await copyFile(path.join(projectMigrations, "0000_init.sql"), path.join(oldFolder, "0000_init.sql"));
    await legacyMigrate(drizzle(client), { migrationsFolder: oldFolder });
    await client.exec(`
      insert into delivery_events (subscription_id, launch_id, kind, title, body, dedupe_key, attempts)
      values ('00000000-0000-0000-0000-000000000001', 'fixture', 'REMINDER', 'Example', 'Fixture', 'once', 1)
    `);

    await migrateDatabase(db, projectMigrations);
    await legacyMigrate(drizzle(client), { migrationsFolder: oldFolder });
    const oldAppView = await client.query("select dedupe_key, status, attempts from delivery_events");
    expect(oldAppView.rows).toEqual([{ dedupe_key: "once", status: "queued", attempts: 1 }]);
    expect((await client.query("select lease_until from delivery_events")).rows).toEqual([{ lease_until: null }]);
    expect(await journal()).toEqual(readMigrationFiles({ migrationsFolder: projectMigrations })
      .map(({ hash, folderMillis }) => ({ hash, created_at: folderMillis })));
  });

  it("records each migration once across overlapping initializers on the embedded client", async () => {
    await Promise.all([
      migrateDatabase(db, projectMigrations),
      migrateDatabase(db, projectMigrations),
    ]);
    expect(await journal()).toHaveLength(2);
    const result = await client.query("select count(*)::int as held from pg_locks where locktype = 'advisory'");
    expect(result.rows).toEqual([{ held: 0 }]);
  });

  it("commits neither schema nor journal after a failed migration and can retry", async () => {
    const meta = path.join(scratch, "meta");
    await mkdir(meta);
    await writeFile(path.join(meta, "_journal.json"), JSON.stringify({ entries: [
      { tag: "first", when: 1, breakpoints: true }, { tag: "second", when: 2, breakpoints: true },
    ] }));
    await writeFile(path.join(scratch, "first.sql"), "create table first_fixture (id integer)");
    const second = path.join(scratch, "second.sql");
    await writeFile(second, "alter table missing_fixture add column id integer");

    await expect(migrateDatabase(db, scratch)).rejects.toThrow();
    const before = await client.query(`
      select to_regclass('public.first_fixture') as fixture,
             to_regclass('drizzle.__drizzle_migrations') as journal,
             (select count(*)::int from pg_locks where locktype = 'advisory') as held
    `);
    expect(before.rows).toEqual([{ fixture: null, journal: null, held: 0 }]);

    await writeFile(second, "alter table first_fixture add column name text");
    await migrateDatabase(db, scratch);
    expect(await journal()).toHaveLength(2);
    await expect(client.query("select id, name from first_fixture")).resolves.toMatchObject({ rows: [] });
  });

  it("holds the transaction advisory lock while executing the migration statements", async () => {
    await mkdir(path.join(scratch, "meta"));
    await writeFile(path.join(scratch, "meta/_journal.json"), JSON.stringify({
      entries: [{ tag: "probe", when: 1, breakpoints: true }],
    }));
    await writeFile(path.join(scratch, "probe.sql"), `
      create table fixture_lock as select mode, granted from pg_locks where locktype = 'advisory'
    `);
    await migrateDatabase(db, scratch);
    expect((await client.query("select mode, granted from fixture_lock")).rows)
      .toEqual([{ mode: "ExclusiveLock", granted: true }]);
  });
});
