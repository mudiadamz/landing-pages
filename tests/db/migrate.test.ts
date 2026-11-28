import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { gate, migrate } from "../../scripts/migrate.mjs";

/**
 * scripts/migrate.mjs, the runner that replaced `supabase migration up`, on a
 * scratch database of its own. (That it builds the real schema is proven by
 * every other file in this suite: global-setup uses it.)
 */

let dir: string;
let url: string;
let admin: pg.Client;

// Suffixed with the run, like global-setup's own database: two runs at once
// (sessions sharing this checkout) must not drop each other's scratch database.
const MIGRATE_DB = `lp_migrate_test_${inject("runId")}`;
const GATE_DB = `lp_gate_test_${inject("runId")}`;

const quiet = { log: () => undefined };
const write = (name: string, sql: string) => writeFileSync(path.join(dir, name), sql);
async function tables(): Promise<string[]> {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  const { rows } = await c.query("select tablename from pg_tables where schemaname = 'public' order by 1");
  await c.end();
  return rows.map((r) => r.tablename);
}

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "lp-migrate-"));
  admin = new pg.Client({ connectionString: inject("dbUrl") });
  await admin.connect();
  await admin.query(`drop database if exists ${MIGRATE_DB} with (force)`);
  await admin.query(`create database ${MIGRATE_DB}`);
  const u = new URL(inject("dbUrl"));
  u.pathname = `/${MIGRATE_DB}`;
  url = u.toString();
});

afterAll(async () => {
  await admin.query(`drop database if exists ${MIGRATE_DB} with (force)`);
  await admin.end();
  rmSync(dir, { recursive: true, force: true });
});

describe("migrate.mjs", () => {
  it("menerapkan berurutan, sekali saja", async () => {
    write("20260101000000_a.sql", "create table a (id int primary key);");
    write("20260102000000_b.sql", "create table b (id int references a(id));");
    expect(await migrate(url, { dir, ...quiet })).toEqual(["20260101000000_a.sql", "20260102000000_b.sql"]);
    expect(await migrate(url, { dir, ...quiet })).toEqual([]);
    expect(await tables()).toEqual(["a", "b"]);
  });

  it("file yang gagal tidak meninggalkan apa pun — tidak setengah, tidak tercatat", async () => {
    write("20260103000000_c.sql", "create table c (id int); select 1/0;");
    await expect(migrate(url, { dir, ...quiet })).rejects.toThrow(/20260103000000_c\.sql/);
    expect(await tables()).toEqual(["a", "b"]);
    write("20260103000000_c.sql", "create table c (id int);");
    expect(await migrate(url, { dir, ...quiet })).toEqual(["20260103000000_c.sql"]);
  });

  it("migration yang sudah jalan lalu diubah → ditolak", async () => {
    write("20260101000000_a.sql", "create table a (id int, extra text);");
    await expect(migrate(url, { dir, ...quiet })).rejects.toThrow(/berubah/);
  });
});

/**
 * `statusOnly` is what scripts/redeploy.sh gates on (`pnpm db:check`).
 *
 * The gate exists because on 2026-09-23 a phase shipped whose migration had
 * never been applied here, and production ran new code against an old schema
 * for seven hours without a single error — the failure mode is a 500 on
 * whichever request first touches the new column, not a broken deploy. So what
 * matters below is that status mode REPORTS pending work and CHANGES NOTHING;
 * a gate that applied the migration while checking would be the thing it was
 * built to prevent.
 */
describe("statusOnly — the deploy gate", () => {
  let gateDir: string;
  let gateUrl: string;

  beforeAll(async () => {
    gateDir = mkdtempSync(path.join(tmpdir(), "lp-gate-"));
    await admin.query(`drop database if exists ${GATE_DB} with (force)`);
    await admin.query(`create database ${GATE_DB}`);
    const u = new URL(inject("dbUrl"));
    u.pathname = `/${GATE_DB}`;
    gateUrl = u.toString();
  });

  afterAll(async () => {
    await admin.query(`drop database if exists ${GATE_DB} with (force)`);
    rmSync(gateDir, { recursive: true, force: true });
  });

  const put = (name: string, sql: string) => writeFileSync(path.join(gateDir, name), sql);
  async function gateTables(): Promise<string[]> {
    const c = new pg.Client({ connectionString: gateUrl });
    await c.connect();
    const { rows } = await c.query("select tablename from pg_tables where schemaname='public' order by 1");
    await c.end();
    return rows.map((r) => r.tablename);
  }

  it("names what is pending, and applies NOTHING", async () => {
    put("20260201000000_x.sql", "create table x (id int);");
    put("20260202000000_y.sql", "create table y (id int);");

    const pending = await migrate(gateUrl, { dir: gateDir, statusOnly: true, ...quiet });
    expect(pending).toEqual(["20260201000000_x.sql", "20260202000000_y.sql"]);
    // The whole point: checking must not be a side effect.
    expect(await gateTables()).toEqual([]);
  });

  it("returns empty once the database is current — that is the ship-allowed signal", async () => {
    await migrate(gateUrl, { dir: gateDir, ...quiet });
    expect(await migrate(gateUrl, { dir: gateDir, statusOnly: true, ...quiet })).toEqual([]);
    expect(await gateTables()).toEqual(["x", "y"]);
  });

  it("a migration added after the last deploy shows up as pending", async () => {
    put("20260203000000_z.sql", "create table z (id int);");
    expect(await migrate(gateUrl, { dir: gateDir, statusOnly: true, ...quiet })).toEqual([
      "20260203000000_z.sql",
    ]);
  });

  it("an EDITED applied migration still throws in status mode, rather than reporting clean", async () => {
    // Drift is the other way a database and a checkout disagree, and a gate that
    // only counted files would wave it through.
    put("20260201000000_x.sql", "create table x (id int, extra text);");
    await expect(migrate(gateUrl, { dir: gateDir, statusOnly: true, ...quiet })).rejects.toThrow(/berubah/);
  });
});

/**
 * `gate()` is what the `migrate` service in docker-compose.yml runs on every
 * deploy (`--gate`). Same refusal as above, plus the one thing every deploy
 * needs from it — the `app` login — and only once nothing is pending. Applying
 * stays a separate, deliberate step (scripts/deploy.sh --apply-migrations).
 */
describe("gate() — the server deploy gate", () => {
  const GATE2_DB = `lp_gate2_test_${inject("runId")}`;
  // The suite's own app password, so setting it again cannot lock other tests out.
  const appPassword = decodeURIComponent(new URL(inject("appDbUrl")).password);
  let gDir: string;
  let gUrl: string;

  beforeAll(async () => {
    gDir = mkdtempSync(path.join(tmpdir(), "lp-gate2-"));
    await admin.query(`drop database if exists ${GATE2_DB} with (force)`);
    await admin.query(`create database ${GATE2_DB}`);
    const u = new URL(inject("dbUrl"));
    u.pathname = `/${GATE2_DB}`;
    gUrl = u.toString();
  });

  afterAll(async () => {
    await admin.query(`drop database if exists ${GATE2_DB} with (force)`);
    rmSync(gDir, { recursive: true, force: true });
  });

  const put = (name: string, sql: string) => writeFileSync(path.join(gDir, name), sql);
  // SCRAM salts every write, so this changes whenever the password is SET —
  // even to the value it already had.
  const appSecret = async () =>
    (await admin.query("select rolpassword from pg_authid where rolname = 'app'")).rows[0].rolpassword;
  async function gTables(): Promise<string[]> {
    const c = new pg.Client({ connectionString: gUrl });
    await c.connect();
    const { rows } = await c.query("select tablename from pg_tables where schemaname='public' order by 1");
    await c.end();
    return rows.map((r) => r.tablename);
  }

  it("pending → names it, applies NOTHING, leaves the app login alone", async () => {
    put("20260301000000_p.sql", "create table p (id int);");
    const before = await appSecret();
    expect(await gate(gUrl, { dir: gDir, appPassword, ...quiet })).toEqual(["20260301000000_p.sql"]);
    expect(await gTables()).toEqual([]);
    expect(await appSecret()).toBe(before);
  });

  it("current → open (empty), applies nothing, refreshes the app login", async () => {
    await migrate(gUrl, { dir: gDir, ...quiet });
    const before = await appSecret();
    expect(await gate(gUrl, { dir: gDir, appPassword, ...quiet })).toEqual([]);
    expect(await gTables()).toEqual(["p"]);
    expect(await appSecret()).not.toBe(before);
    const c = new pg.Client({ connectionString: inject("appDbUrl") });
    await c.connect(); // still logs in with it
    await c.end();
  });
});
