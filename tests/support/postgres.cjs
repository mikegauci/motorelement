const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFile, execFileSync } = require("node:child_process");

const MIGRATIONS = path.resolve(__dirname, "../../supabase/migrations");
const BASE_SCHEMA = `
  do $$ begin
    if to_regrole('anon') is null then create role anon; end if;
    if to_regrole('authenticated') is null then create role authenticated; end if;
    if to_regrole('service_role') is null then create role service_role bypassrls; end if;
  end $$;
  create schema private;
  grant usage on schema private to authenticated;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;`;

function createDatabase(name) {
  const database = `${name}_${process.pid}`;
  const env = { ...process.env, LC_ALL: "C" };
  let cluster = null;

  if (env.PGHOST) {
    assert.ok(["localhost", "127.0.0.1"].includes(env.PGHOST) || env.PGHOST.startsWith("/"), "Use a local disposable Postgres");
  } else {
    cluster = fs.mkdtempSync(path.join(os.tmpdir(), "gc-pg-"));
    execFileSync("initdb", ["-D", `${cluster}/data`, "-U", "postgres", "-A", "trust", "--locale=C", "-E", "UTF8", "--no-sync"], { env, stdio: "ignore" });
    execFileSync("pg_ctl", ["-D", `${cluster}/data`, "-w", "-l", `${cluster}/log`, "-o", `-k ${cluster} -h '' -F`, "start"], { env, stdio: "ignore" });
    env.PGHOST = cluster;
    env.PGUSER = "postgres";
  }
  execFileSync("psql", ["-Xqc", `create database ${database}`, "postgres"], { env });

  function sql(query, role = "service_role") {
    return new Promise((resolve, reject) => {
      execFile("psql", ["-XqtA", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose", "-d", database, "-c", `set role ${role}`, "-c", query],
        { env, maxBuffer: 32 * 1024 * 1024 },
        (error, out, err) => (error ? reject(new Error(err.trim())) : resolve(out.trim())));
    });
  }

  function migrate(file) {
    execFileSync("psql", ["-Xq", "-v", "ON_ERROR_STOP=1", "-d", database, "-f", path.join(MIGRATIONS, file)], { env });
  }

  function drop() {
    if (cluster) {
      execFileSync("pg_ctl", ["-D", `${cluster}/data`, "-m", "immediate", "stop"], { env, stdio: "ignore" });
      fs.rmSync(cluster, { recursive: true, force: true });
      return;
    }
    execFileSync("psql", ["-Xqc", `drop database ${database} with (force)`, "-c", "drop role anon, authenticated, service_role", "postgres"], { env });
  }

  return { sql, migrate, drop, setup: (tables) => sql(BASE_SCHEMA + tables, "postgres") };
}

module.exports = { createDatabase };
