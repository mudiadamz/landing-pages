import pg from "pg";
import type { TestProject } from "vitest/node";
import { migrate } from "../../scripts/migrate.mjs";

/**
 * Runs once before `pnpm test:db`: builds a database from nothing, on plain
 * Postgres (docs/plans/remove-supabase.md, fase 4).
 *
 * Every run creates its own database, `lp_test_<pid>`, applies db/migrations to
 * it with the same runner production uses, and drops it when the run ends. So
 * the suite never runs against a schema that is behind the files (the old setup
 * had to refuse that case), and it proves on every run that the migrations
 * alone produce a working database — no Supabase, no hand-made state.
 *
 * One database PER RUN, not one fixed `lp_test`: several sessions work in this
 * checkout at once (CLAUDE.md → "Beberapa sesi sekaligus") against the same
 * Postgres. With one name, a second run's `drop database … with (force)` cut
 * the first run's connections halfway through its tests.
 *
 * Two URLs are handed to the tests:
 * - `dbUrl`    — the owner. Fixtures, and the SQL harness that switches roles.
 * - `appDbUrl` — the `app` role, with exactly the rights production gives the
 *   application. Code under test (lib/backend) connects as this, so a missing
 *   grant fails here instead of in production.
 *
 * TEST_DATABASE_URL points at the server (any database on it; default: the
 * container from compose.dev.yml).
 */

declare module "vitest" {
  export interface ProvidedContext {
    dbUrl: string;
    appDbUrl: string;
    /** Suffix for any database a test file creates for itself (migrate.test.ts). */
    runId: string;
  }
}

/** Same as .env.development.local — roles belong to the server, so dev and tests share it. */
const APP_PASSWORD = "app";

/** Every database a run creates: `lp_test_<pid>` here, the two in migrate.test.ts. */
const RUN_DB = /^lp_(test|migrate_test|gate_test)(?:_(\d+))?$/;

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    // EPERM: the process exists, it just isn't ours.
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

/**
 * Drop the databases of runs that died without their teardown (killed, crashed
 * terminal). Only ones nobody is connected to and whose pid is gone — a live
 * run's database is never touched, even between its setup and its first test.
 * The unsuffixed names are what runs made before databases were per run.
 */
async function dropAbandoned(admin: pg.Client) {
  const { rows } = await admin.query<{ datname: string }>(
    `select datname from pg_database d
      where not exists (select 1 from pg_stat_activity a where a.datname = d.datname)`,
  );
  for (const { datname } of rows) {
    const m = RUN_DB.exec(datname);
    if (!m || (m[2] && isRunning(Number(m[2])))) continue;
    // No `with (force)`: if someone connected in the meantime, it is not abandoned.
    await admin.query(`drop database if exists ${datname}`).catch(() => undefined);
  }
}

export default async function setup(project: TestProject) {
  const server = new URL(process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54329/postgres");
  const runId = String(process.pid);
  const name = `lp_test_${runId}`;

  const admin = new pg.Client({ connectionString: server.toString() });
  try {
    await admin.connect();
  } catch (e) {
    throw new Error(
      `Postgres tes tidak bisa dihubungi (${server.host}). Nyalakan dulu:\n` +
        "  docker compose -f compose.dev.yml up -d\n" +
        `(${e instanceof Error ? e.message : e})`,
    );
  }

  const dbUrl = new URL(server);
  dbUrl.pathname = `/${name}`;
  try {
    await dropAbandoned(admin);
    // The baseline CREATES ROLES, and roles belong to the whole server, not to
    // one database. On a server that doesn't have them yet (a new container),
    // two runs building at once both see no role, both create it, and all but
    // one fail: duplicate key value violates unique constraint
    // "pg_authid_rolname_index" (tried: 2 of 3 parallel builds). migrate.mjs's
    // own advisory lock is per database, so it does not stop that. One build at
    // a time, then — a few seconds; the tests themselves still run side by side.
    await admin.query("select pg_advisory_lock(hashtext('lp-test-build'))");
    try {
      // A database of this name can only be left over from a dead run whose pid
      // has been reused.
      await admin.query(`drop database if exists ${name} with (force)`);
      await admin.query(`create database ${name}`);
      // The same call the `migrate` service makes in production, password included
      // (the baseline creates `app` without a login — no password belongs in git).
      await migrate(dbUrl.toString(), { log: () => undefined, appPassword: APP_PASSWORD });
    } finally {
      await admin.query("select pg_advisory_unlock(hashtext('lp-test-build'))");
    }
  } finally {
    await admin.end();
  }

  const appDbUrl = new URL(dbUrl);
  appDbUrl.username = "app";
  appDbUrl.password = APP_PASSWORD;

  project.provide("dbUrl", dbUrl.toString());
  project.provide("appDbUrl", appDbUrl.toString());
  project.provide("runId", runId);

  return async () => {
    const c = new pg.Client({ connectionString: server.toString() });
    await c.connect();
    try {
      await c.query(`drop database if exists ${name} with (force)`);
    } finally {
      await c.end();
    }
  };
}
