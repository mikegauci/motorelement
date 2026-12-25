const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { execFile, execFileSync } = require("node:child_process");
const load = require("jiti")(__filename, { alias: { "@": path.resolve(__dirname, "..") } });
process.env.GIFT_CARD_SECRET = "test-only-gift-card-secret-not-for-production";
const codes = load("../lib/giftCards/codes");

const MIGRATION = path.resolve(__dirname, "../supabase/migrations/20261225100526_gift_card_balances.sql");
const DATABASE = `gift_cards_${process.pid}`;
const env = { ...process.env, LC_ALL: "C" };
let cluster = null;

function start() {
  if (env.PGHOST) {
    assert.ok(["localhost", "127.0.0.1"].includes(env.PGHOST) || env.PGHOST.startsWith("/"), "Use a local disposable Postgres");
  } else {
    cluster = fs.mkdtempSync(path.join(os.tmpdir(), "gc-pg-"));
    execFileSync("initdb", ["-D", `${cluster}/data`, "-U", "postgres", "-A", "trust", "--locale=C", "-E", "UTF8", "--no-sync"], { env, stdio: "ignore" });
    execFileSync("pg_ctl", ["-D", `${cluster}/data`, "-w", "-l", `${cluster}/log`, "-o", `-k ${cluster} -h '' -F`, "start"], { env, stdio: "ignore" });
    env.PGHOST = cluster;
    env.PGUSER = "postgres";
  }
  execFileSync("psql", ["-Xqc", `create database ${DATABASE}`, "postgres"], { env });
}

function sql(query, role = "service_role") {
  return new Promise((resolve, reject) => {
    execFile("psql", ["-XqtA", "-v", "ON_ERROR_STOP=1", "-d", DATABASE, "-c", `set role ${role}`, "-c", query], { env },
      (error, out, err) => (error ? reject(new Error(err.trim())) : resolve(out.trim())));
  });
}

const json = async (query) => JSON.parse(await sql(`select to_jsonb(r) from ${query} r`));
const card = (id) => json(`(select * from public.gift_cards where id='${id}')`);
const issue = (amount, { key = randomUUID(), kind = "store_credit", expires = "null" } = {}) =>
  json(`public.issue_gift_card('${key}','${randomUUID()}','x','ABCD','${kind}','admin',${amount},${expires},p_actor=>'staff@example.com')`);
const hold = (id, amount, key = randomUUID()) => json(`public.hold_gift_card('${key}','${id}',${amount})`);
const capture = (id) => json(`public.capture_gift_card_hold('${id}')`);
const release = (id) => json(`public.release_gift_card_hold('${id}')`);
const refund = (id, amount, key = randomUUID()) => json(`public.refund_gift_card('${key}','${id}',${amount})`);
const adjust = (id, change, { key = randomUUID(), reason = "Correction" } = {}) =>
  json(`public.adjust_gift_card('${key}','${id}',${change},'staff@example.com','${reason}')`);
const disable = (id, disabled, key = randomUUID()) =>
  json(`public.set_gift_card_disabled('${key}','${id}',${disabled},'staff@example.com','Lost card')`);
const expire = (id) => sql(`update public.gift_cards set expires_at=now()-interval '1 day' where id='${id}'`, "postgres");
const entries = async (id) => Number(await sql(`select count(*) from public.gift_card_entries where gift_card_id='${id}'`));

async function assertBalance(id, balance, held) {
  const row = await card(id);
  assert.deepEqual([row.balance, row.held], [balance, held]);
  const total = await sql(`select sum(balance_change)||','||sum(held_change) from public.gift_card_entries where gift_card_id='${id}'`);
  assert.equal(total, `${balance},${held}`);
}

test.before(async () => {
  start();
  await sql(`
    do $$ begin
      if to_regrole('anon') is null then create role anon; end if;
      if to_regrole('authenticated') is null then create role authenticated; end if;
      if to_regrole('service_role') is null then create role service_role bypassrls; end if;
    end $$;
    create schema private;
    grant usage on schema private to authenticated;
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
    create table public.customers(id uuid primary key);
    create table public.orders(id uuid primary key);`, "postgres");
  execFileSync("psql", ["-Xq", "-v", "ON_ERROR_STOP=1", "-d", DATABASE, "-f", MIGRATION], { env });
});

test.after(() => {
  if (cluster) {
    execFileSync("pg_ctl", ["-D", `${cluster}/data`, "-m", "immediate", "stop"], { env, stdio: "ignore" });
    fs.rmSync(cluster, { recursive: true, force: true });
    return;
  }
  execFileSync("psql", ["-Xqc", `drop database ${DATABASE} with (force)`, "-c", "drop role anon, authenticated, service_role", "postgres"], { env });
});

test("codes are readable, normalised and unique", () => {
  const seen = new Set(Array.from({ length: 2000 }, codes.generateGiftCardCode));
  assert.equal(seen.size, 2000);
  for (const code of seen) assert.match(code, /^[A-HJKMNP-Z2-9]{16}$/);
  const [code] = seen;
  const shown = codes.formatGiftCardCode(code);
  assert.match(shown, /^(.{4}-){3}.{4}$/);
  assert.equal(codes.normaliseGiftCardCode(` ${shown.toLowerCase().replaceAll("-", " ")} `), code);
  for (const bad of ["", null, code.slice(1), code + "A", "0".repeat(16), "A".repeat(500)])
    assert.equal(codes.normaliseGiftCardCode(bad), null);
});

test("stored codes need the secret and their own hash to be read", () => {
  const code = codes.generateGiftCardCode();
  const hash = codes.hashGiftCardCode(code);
  const stored = codes.encryptGiftCardCode(code);
  assert.ok(!stored.includes(code) && !hash.includes(code));
  assert.notEqual(stored, codes.encryptGiftCardCode(code));
  assert.equal(codes.decryptGiftCardCode(stored, hash), code);
  assert.throws(() => codes.decryptGiftCardCode(stored, codes.hashGiftCardCode(codes.generateGiftCardCode())));
  const secret = process.env.GIFT_CARD_SECRET;
  try {
    process.env.GIFT_CARD_SECRET = secret + "x";
    assert.notEqual(codes.hashGiftCardCode(code), hash);
    assert.throws(() => codes.decryptGiftCardCode(stored, hash));
    process.env.GIFT_CARD_SECRET = "short";
    assert.throws(() => codes.hashGiftCardCode(code), /32 characters/);
  } finally {
    process.env.GIFT_CARD_SECRET = secret;
  }
});

test("concurrent holds cannot overspend", async () => {
  const { id } = await issue(5000);
  const results = await Promise.allSettled(Array.from({ length: 12 }, () => hold(id, 1500)));
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 3);
  for (const r of results) if (r.status === "rejected") assert.match(r.reason.message, /insufficient_balance/);
  await assertBalance(id, 5000, 4500);
});

test("concurrent calls with one key apply once", async () => {
  const key = randomUUID();
  const cards = await Promise.all(Array.from({ length: 6 }, () => issue(5000, { key })));
  assert.equal(new Set(cards.map((c) => c.id)).size, 1);
  const { id } = cards[0];
  const holdKey = randomUUID();
  const holds = await Promise.all(Array.from({ length: 6 }, () => hold(id, 2000, holdKey)));
  assert.equal(new Set(holds.map((h) => h.id)).size, 1);
  await Promise.all(Array.from({ length: 6 }, () => capture(holds[0].id)));
  await assertBalance(id, 3000, 0);
  const refundKey = randomUUID();
  await Promise.all(Array.from({ length: 6 }, () => refund(holds[0].id, 500, refundKey)));
  const adjustKey = randomUUID();
  await Promise.all(Array.from({ length: 6 }, () => adjust(id, 100, { key: adjustKey })));
  await assertBalance(id, 3600, 0);
  assert.equal(await entries(id), 5);
});

test("a key cannot be reused for something else", async () => {
  const key = randomUUID();
  const { id } = await issue(5000, { key });
  await assert.rejects(issue(4000, { key }), /key_reused/);
  await assert.rejects(hold(id, 100, key), /key_reused/);
  await hold(id, 100, "hold-" + key);
  await assert.rejects(hold(id, 200, "hold-" + key), /key_reused/);
  await adjust(id, 100, { key: "adjust-" + key });
  await assert.rejects(adjust(id, 200, { key: "adjust-" + key }), /key_reused/);
  await assertBalance(id, 5100, 100);
});

test("a balance is spent over several orders and never goes below zero", async () => {
  const { id } = await issue(5000, { kind: "gift_card" });
  await capture((await hold(id, 3000)).id);
  await assert.rejects(hold(id, 2001), /insufficient_balance/);
  await capture((await hold(id, 2000)).id);
  await assertBalance(id, 0, 0);
  await assert.rejects(hold(id, 1), /insufficient_balance/);
  for (const amount of [0, -5, "null"]) await assert.rejects(hold(id, amount), /invalid_amount/);
});

test("a released hold returns the money and cannot be captured", async () => {
  const { id } = await issue(5000);
  const held = await hold(id, 5000);
  await release(held.id);
  await release(held.id);
  await assertBalance(id, 5000, 0);
  await assert.rejects(capture(held.id), /hold_released/);
  const second = await hold(id, 5000);
  await capture(second.id);
  await assert.rejects(release(second.id), /hold_captured/);
  await assertBalance(id, 0, 0);
});

test("a hold is either captured or released when both race", async () => {
  const { id } = await issue(1000);
  const held = await hold(id, 1000);
  const results = await Promise.allSettled([capture(held.id), release(held.id)]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const row = await card(id);
  assert.ok([0, 1000].includes(row.balance));
  assert.equal(row.held, 0);
});

test("refunds are limited to what the order spent", async () => {
  const { id } = await issue(5000);
  const held = await hold(id, 3000);
  await assert.rejects(refund(held.id, 100), /hold_not_captured/);
  await capture(held.id);
  await refund(held.id, 1000);
  await assert.rejects(refund(held.id, 2001), /refund_too_large/);
  const results = await Promise.allSettled([refund(held.id, 2000), refund(held.id, 2000)]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  await assertBalance(id, 5000, 0);
  assert.equal((await card(id)).expires_at, null);
});

test("expired credit cannot be spent, but an open checkout finishes and a refund extends it", async () => {
  const { id } = await issue(5000, { expires: "now()+interval '1 year'" });
  const held = await hold(id, 2000);
  await expire(id);
  await assert.rejects(hold(id, 100), /expired/);
  await assert.rejects(adjust(id, 100), /expired/);
  await capture(held.id);
  await refund(held.id, 2000);
  const days = (Date.parse((await card(id)).expires_at) - Date.now()) / 86400000;
  assert.ok(days > 29.9 && days < 30.1);
  await hold(id, 5000);
  const later = await issue(1000, { expires: "now()+interval '1 year'" });
  const laterHold = await hold(later.id, 1000);
  await capture(laterHold.id);
  await refund(laterHold.id, 1000);
  assert.equal((await card(later.id)).expires_at, later.expires_at);
  await assert.rejects(issue(1000, { expires: "now()-interval '1 day'" }), /expired/);
  await assert.rejects(issue(1000, { kind: "gift_card", expires: "now()+interval '1 year'" }), /gift_cards_never_expire/);
});

test("a disabled card is frozen and can be enabled again", async () => {
  const { id } = await issue(5000);
  const held = await hold(id, 1000);
  const key = randomUUID();
  await disable(id, true, key);
  await disable(id, true, key);
  await disable(id, true);
  await assert.rejects(hold(id, 100), /card_disabled/);
  await capture(held.id);
  await refund(held.id, 1000);
  assert.equal((await card(id)).status, "disabled");
  await disable(id, false);
  await hold(id, 5000);
  assert.equal(await entries(id), 7);
});

test("adjustments need a reason and leave held money alone", async () => {
  const { id } = await issue(5000);
  await hold(id, 3000);
  await assert.rejects(adjust(id, -2001), /insufficient_balance/);
  await assert.rejects(adjust(id, 100, { reason: "  " }), /reason_required/);
  await assert.rejects(adjust(id, 0), /invalid_amount/);
  await adjust(id, -2000);
  await assertBalance(id, 3000, 3000);
  const last = await json(`(select * from public.gift_card_entries where gift_card_id='${id}' order by id desc limit 1)`);
  assert.deepEqual([last.actor, last.reason, last.balance_after], ["staff@example.com", "Correction", 3000]);
});

test("customers have no access and the ledger cannot be rewritten", async () => {
  const { id } = await issue(5000);
  const calls = [
    `select public.issue_gift_card('k','h','e','ABCD','gift_card','admin',100)`,
    `select public.hold_gift_card('k','${id}',100)`,
    `select public.capture_gift_card_hold('${id}')`,
    `select public.release_gift_card_hold('${id}')`,
    `select public.refund_gift_card('k','${id}',100)`,
    `select public.adjust_gift_card('k','${id}',100,'a','b')`,
    `select public.set_gift_card_disabled('k','${id}',true,'a','b')`,
    `select * from public.gift_cards`,
    `select * from public.gift_card_holds`,
    `select * from public.gift_card_entries`,
  ];
  for (const role of ["anon", "authenticated"])
    for (const call of calls) await assert.rejects(sql(call, role), /permission denied/, `${role}: ${call}`);
  await assert.rejects(sql(`update public.gift_cards set balance=1`), /permission denied/);
  await assert.rejects(sql(`insert into public.gift_card_holds(gift_card_id,amount) values('${id}',1)`), /permission denied/);
  for (const change of ["update public.gift_card_entries set reason='x'", "delete from public.gift_card_entries", "truncate public.gift_card_entries"])
    await assert.rejects(sql(change, "postgres"), /append-only/);
  const open = await sql(`select count(*) from pg_class where relname like 'gift_card%' and relkind='r' and not relrowsecurity`, "postgres");
  assert.equal(open, "0");
});
