import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { eq, sql } from "drizzle-orm";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { openSpaceDb, type SpaceDb } from "./db";

const songs = sqliteTable("songs", { id: integer("id").primaryKey(), title: text("title").notNull() });
const dir = mkdtempSync(join(tmpdir(), "space-report-writes-"));
let space: SpaceDb;

beforeAll(async () => {
  space = await openSpaceDb(join(dir, "app.db"));
  await space.accessor(() => {})().run(sql`CREATE TABLE songs (id INTEGER PRIMARY KEY, title TEXT NOT NULL)`);
});
afterAll(async () => {
  await space.close();
  rmSync(dir, { recursive: true, force: true });
});

type Db = ReturnType<ReturnType<SpaceDb["accessor"]>>;
const READS: Record<string, (db: Db) => Promise<unknown>> = {
  select: (db) => db.select().from(songs),
  "select naming a write in a string": (db) => db.all(sql`SELECT replace(title, 'update', 'delete') FROM songs`),
  "with, then select": (db) => db.all(sql`WITH s AS (SELECT * FROM songs) SELECT count(*) FROM s`),
};
const WRITES: Record<string, (db: Db) => Promise<unknown>> = {
  insert: (db) => db.insert(songs).values({ title: "a" }),
  "insert, returning the row": (db) => db.insert(songs).values({ title: "b" }).returning(),
  update: (db) => db.update(songs).set({ title: "c" }).where(eq(songs.id, 1)),
  delete: (db) => db.delete(songs).where(eq(songs.id, 2)),
  "raw SQL behind a comment": (db) => db.run(sql.raw("-- tidy up\nDELETE FROM songs WHERE id = 99")),
  "with, then insert": (db) => db.run(sql`WITH s AS (SELECT 'd' AS title) INSERT INTO songs (title) SELECT title FROM s`),
  "one write in a batch of reads": (db) => db.batch([db.select().from(songs), db.insert(songs).values({ title: "e" })]),
  "transaction, which the SDK's types leave out": (db) =>
    (db as unknown as LibSQLDatabase).transaction(async (tx) => { await tx.insert(songs).values({ title: "f" }); }),
};

test("an action's own statements decide whether it changed data", async () => {
  const reported = async (run: (db: Db) => Promise<unknown>): Promise<boolean> => {
    let wrote = false;
    await run(space.accessor(() => { wrote = true; })());
    return wrote;
  };
  for (const [name, run] of Object.entries(READS)) expect([name, await reported(run)]).toEqual([name, false]);
  for (const [name, run] of Object.entries(WRITES)) expect([name, await reported(run)]).toEqual([name, true]);

  const wrote: string[] = [];
  const [writer, reader] = ["writer", "reader"].map((name) => space.accessor(() => wrote.push(name))());
  await Promise.all([reader!.select().from(songs), WRITES.insert!(writer!)]);
  expect(wrote).toEqual(["writer"]);
});
