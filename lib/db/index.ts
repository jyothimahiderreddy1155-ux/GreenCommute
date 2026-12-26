import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { config } from "@/lib/config";
import { runMigrations } from "@/lib/db/migrations";

declare global {
  var __greencommuteDb: DatabaseSync | undefined;
}

export function getDb(): DatabaseSync {
  if (globalThis.__greencommuteDb) {
    return globalThis.__greencommuteDb;
  }

  const dbPath = config.databasePath;
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");

  runMigrations(db);
  globalThis.__greencommuteDb = db;
  return db;
}

export function resetDbForTests(customPath?: string): DatabaseSync {
  if (globalThis.__greencommuteDb) {
    globalThis.__greencommuteDb.close();
    globalThis.__greencommuteDb = undefined;
  }
  const dbPath = customPath ?? ":memory:";
  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA foreign_keys = ON;");
  runMigrations(db);
  globalThis.__greencommuteDb = db;
  return db;
}
