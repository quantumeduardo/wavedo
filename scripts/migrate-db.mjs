import { readdir, readFile } from "node:fs/promises";
import nextEnv from "@next/env";
import pg from "pg";

nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const connectionString = process.env.DATABASE_URL?.trim();
if (!connectionString) {
  console.error("Set DATABASE_URL before running database migrations.");
  process.exit(1);
}

const directory = new URL("../db/migrations/", import.meta.url);
const client = new pg.Client({ connectionString, connectionTimeoutMillis: 10000 });

try {
  const files = (await readdir(directory)).filter(name => /^\d+_[a-z0-9_]+\.sql$/.test(name)).sort();
  await client.connect();
  await client.query("BEGIN");
  await client.query("SET LOCAL lock_timeout = '10s'");
  await client.query("SELECT pg_advisory_xact_lock(520, 1)");
  await client.query(`
    CREATE TABLE IF NOT EXISTS wavedo_schema_migrations (
      name text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  const { rows } = await client.query("SELECT name FROM wavedo_schema_migrations");
  const applied = new Set(rows.map(row => row.name));
  const pending = files.filter(name => !applied.has(name));
  for (const name of pending) {
    const sql = await readFile(new URL(name, directory), "utf8");
    await client.query(sql);
    await client.query("INSERT INTO wavedo_schema_migrations (name) VALUES ($1)", [name]);
  }
  await client.query("COMMIT");
  console.log(pending.length ? `Applied migrations: ${pending.join(", ")}` : "Database schema is up to date.");
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  const code = typeof error.code === "string" && /^[A-Z0-9_]+$/.test(error.code) ? ` (${error.code})` : "";
  console.error(`Database migration failed${code}. Check the connection and migration permissions.`);
  process.exitCode = 1;
} finally {
  await client.end();
}
