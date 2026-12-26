import { siteUrl } from "@/lib/email/layout";

const DEFAULT_API_HOST = "https://us.posthog.com";
const LIVE_WINDOW_MINUTES = 5;
const BREAKDOWN_LIMIT = 10;

type Row = Record<string, unknown>;
type QueryValues = Record<string, string>;

export type CountRow = { label: string; count: number; views?: number };

export type LiveVisitors = {
  total: number;
  pages: CountRow[];
  countries: CountRow[];
  devices: CountRow[];
  recent: Array<{ path: string; country: string; device: string; seenAt: string }>;
};

export type FunnelStep = { key: string; label: string; count: number; base: number | null; baseLabel?: string };

export type VisitorAnalytics = {
  totals: { views: number; visitors: number; sessions: number };
  series: Array<{ date: string; views: number; visitors: number }>;
  pages: CountRow[];
  entryPages: CountRow[];
  referrers: CountRow[];
  countries: CountRow[];
  cities: CountRow[];
  devices: CountRow[];
  browsers: CountRow[];
  systems: CountRow[];
  funnel: FunnelStep[];
};

export type AnalyticsResult<T> =
  | { status: "ok"; data: T }
  | { status: "not_configured" }
  | { status: "error"; message: string };

export type ConversionRow = {
  label: string;
  visitors: number;
  designs: number;
  carts: number;
  orders: number;
  revenue: number;
};

type ConversionAnalytics = {
  sources: ConversionRow[];
  campaigns: ConversionRow[];
  devices: ConversionRow[];
  countries: ConversionRow[];
  loyalty: { fresh: number; returning: number };
};

type Range = { from: string | null; to: string | null };

function config() {
  const key = process.env.POSTHOG_PERSONAL_API_KEY?.trim();
  const projectId = process.env.POSTHOG_PROJECT_ID?.trim();
  if (!key || !projectId) return null;
  const ingestHost = process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim();
  const apiHost =
    process.env.POSTHOG_API_HOST?.trim() ||
    (ingestHost?.includes(".i.posthog.com")
      ? ingestHost.replace(".i.posthog.com", ".posthog.com")
      : DEFAULT_API_HOST);
  return { key, projectId, apiHost: apiHost.replace(/\/+$/, "") };
}

function analyticsConfigured() {
  return config() !== null;
}

export function siteHost() {
  try {
    return new URL(siteUrl()).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function hostCondition(values: QueryValues) {
  const host = siteHost();
  if (!host) return "1 = 0";
  values.host = host;
  values.wwwHost = `www.${host}`;
  return "properties.$host IN ({host}, {wwwHost})";
}

function toClickHouseTime(iso: string) {
  return iso.replace("T", " ").replace(/\.\d+Z?$|Z$/, "");
}

function rangeCondition(range: Range, values: QueryValues) {
  const parts: string[] = [];
  if (range.from) {
    values.from = toClickHouseTime(range.from);
    parts.push("timestamp >= toDateTime({from}, 'UTC')");
  }
  if (range.to) {
    values.to = toClickHouseTime(range.to);
    parts.push("timestamp <= toDateTime({to}, 'UTC')");
  }
  return parts.length ? parts.join(" AND ") : "1 = 1";
}

async function hogql(query: string, values: QueryValues): Promise<Row[]> {
  const settings = config();
  if (!settings) throw new Error("PostHog is not configured");
  const response = await fetch(`${settings.apiHost}/api/projects/${settings.projectId}/query/`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${settings.key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query: { kind: "HogQLQuery", query, values } }),
    cache: "no-store",
  });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`PostHog query failed (${response.status}): ${body.slice(0, 200)}`);
  }
  const payload = (await response.json()) as { results?: unknown[][]; columns?: string[] };
  const columns = payload.columns ?? [];
  return (payload.results ?? []).map((row) =>
    Object.fromEntries(columns.map((column, index) => [column, row[index]]))
  );
}

function text(value: unknown, fallback = "Unknown") {
  return typeof value === "string" && value.trim() ? value : fallback;
}

function num(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function tally(labels: string[], limit = BREAKDOWN_LIMIT): CountRow[] {
  const counts = new Map<string, number>();
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1);
  return Array.from(counts, ([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

async function run<T>(load: () => Promise<T>): Promise<AnalyticsResult<T>> {
  if (!analyticsConfigured()) return { status: "not_configured" };
  try {
    return { status: "ok", data: await load() };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn("[analytics]", message);
    return { status: "error", message };
  }
}

export function getLiveVisitors(): Promise<AnalyticsResult<LiveVisitors>> {
  return run(async () => {
    const values: QueryValues = {};
    const rows = await hogql(
      `SELECT
         argMax(properties.$pathname, timestamp) AS path,
         argMax(properties.$geoip_country_name, timestamp) AS country,
         argMax(properties.$device_type, timestamp) AS device,
         max(timestamp) AS seen
       FROM events
       WHERE event IN ('$pageview', 'page_ping')
         AND timestamp > now() - INTERVAL ${LIVE_WINDOW_MINUTES} MINUTE
         AND ${hostCondition(values)}
       GROUP BY distinct_id
       ORDER BY seen DESC
       LIMIT 1000`,
      values
    );
    const visitors = rows.map((row) => ({
      path: text(row.path, "/"),
      country: text(row.country),
      device: text(row.device),
      seenAt: String(row.seen ?? ""),
    }));
    return {
      total: visitors.length,
      pages: tally(visitors.map((visitor) => visitor.path)),
      countries: tally(visitors.map((visitor) => visitor.country), 5),
      devices: tally(visitors.map((visitor) => visitor.device), 3),
      recent: visitors.slice(0, 15),
    };
  });
}

async function breakdown(expression: string, where: string, values: QueryValues) {
  const rows = await hogql(
    `SELECT ${expression} AS label, count(DISTINCT distinct_id) AS visitors, count() AS views
     FROM events
     WHERE event = '$pageview' AND ${where}
     GROUP BY label
     ORDER BY visitors DESC, views DESC
     LIMIT ${BREAKDOWN_LIMIT}`,
    values
  );
  return rows.map((row) => ({ label: text(row.label), count: num(row.visitors), views: num(row.views) }));
}

async function sessionBreakdown(expression: string, where: string, values: QueryValues, limit = BREAKDOWN_LIMIT) {
  const rows = await hogql(
    `SELECT label, count() AS sessions FROM (
       SELECT properties.$session_id AS session, argMin(${expression}, timestamp) AS label
       FROM events
       WHERE event = '$pageview' AND ${where}
       GROUP BY session
     )
     GROUP BY label
     ORDER BY sessions DESC
     LIMIT ${limit}`,
    values
  );
  return rows.map((row) => ({ label: text(row.label, ""), count: num(row.sessions) }));
}

function referrerRows(rows: CountRow[]) {
  const host = siteHost();
  const merged = new Map<string, number>();
  for (const row of rows) {
    const domain = row.label.replace(/^www\./, "");
    if (host && domain === host) continue;
    const label = !domain || domain === "$direct" ? "Direct / none" : domain;
    merged.set(label, (merged.get(label) ?? 0) + row.count);
  }
  return Array.from(merged, ([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, BREAKDOWN_LIMIT);
}

const SOURCE_EXPRESSION =
  "coalesce(nullIf(toString(properties.utm_source), ''), nullIf(toString(properties.$referring_domain), ''), '')";
const CAMPAIGN_EXPRESSION = `if(coalesce(toString(properties.utm_campaign), '') = '', '', concat(${SOURCE_EXPRESSION}, ' / ', toString(properties.utm_campaign)))`;

async function conversion(expression: string, range: Range, limit = BREAKDOWN_LIMIT): Promise<ConversionRow[]> {
  const values: QueryValues = {};
  const where = `${rangeCondition(range, values)} AND (event = 'order_paid' OR ${hostCondition(values)})`;
  const rows = await hogql(
    `SELECT label,
       countIf(seen) AS visitors,
       countIf(designed) AS designs,
       countIf(carted) AS carts,
       sum(paid) AS orders,
       sum(value) AS revenue
     FROM (
       SELECT
         distinct_id,
         argMinIf(${expression}, timestamp, event = '$pageview') AS label,
         max(event = '$pageview') AS seen,
         max(event = 'generate_artwork') AS designed,
         max(event = 'add_to_cart') AS carted,
         countIf(event = 'order_paid') AS paid,
         sumIf(coalesce(toFloat(properties.value), 0), event = 'order_paid') AS value
       FROM events
       WHERE event IN ('$pageview', 'generate_artwork', 'add_to_cart', 'order_paid')
         AND ${where}
       GROUP BY distinct_id
     )
     GROUP BY label
     ORDER BY visitors DESC, revenue DESC
     LIMIT ${limit}`,
    values
  );
  return rows.map((row) => ({
    label: text(row.label, ""),
    visitors: num(row.visitors),
    designs: num(row.designs),
    carts: num(row.carts),
    orders: num(row.orders),
    revenue: Math.round(num(row.revenue) * 100),
  }));
}

export function mergeSources(rows: ConversionRow[], host: string): ConversionRow[] {
  const merged = new Map<string, ConversionRow>();
  for (const row of rows) {
    const domain = row.label.toLowerCase().replace(/^www\./, "");
    const unknown = !domain || domain === host || domain === "stripe.com" || domain.endsWith(".stripe.com");
    const label = unknown ? "Unknown" : domain === "$direct" ? "Direct" : domain;
    const entry = merged.get(label) ?? { label, visitors: 0, designs: 0, carts: 0, orders: 0, revenue: 0 };
    entry.visitors += row.visitors;
    entry.designs += row.designs;
    entry.carts += row.carts;
    entry.orders += row.orders;
    entry.revenue += row.revenue;
    merged.set(label, entry);
  }
  return Array.from(merged.values())
    .sort((a, b) => b.visitors - a.visitors || b.revenue - a.revenue)
    .slice(0, BREAKDOWN_LIMIT);
}

async function loyalty(range: Range): Promise<ConversionAnalytics["loyalty"]> {
  const values: QueryValues = {};
  const inRange = rangeCondition(range, values);
  const until = range.to ? "timestamp <= toDateTime({to}, 'UTC')" : "1 = 1";
  const [row] = await hogql(
    `SELECT countIf(visits = 1) AS fresh, countIf(visits > 1) AS returning_count
     FROM (
       SELECT distinct_id, count(DISTINCT properties.$session_id) AS visits, countIf(${inRange}) AS recent
       FROM events
       WHERE event = '$pageview' AND properties.remembered = true AND ${until} AND ${hostCondition(values)}
       GROUP BY distinct_id
     )
     WHERE recent > 0`,
    values
  );
  return { fresh: num(row?.fresh), returning: num(row?.returning_count) };
}

export function getConversionAnalytics(range: Range): Promise<AnalyticsResult<ConversionAnalytics>> {
  return run(async () => {
    const [sources, campaigns, devices, countries, visitors] = await Promise.all([
      conversion(SOURCE_EXPRESSION, range, 200),
      conversion(CAMPAIGN_EXPRESSION, range, BREAKDOWN_LIMIT + 1),
      conversion("coalesce(toString(properties.$device_type), '')", range),
      conversion("coalesce(toString(properties.$geoip_country_name), '')", range),
      loyalty(range),
    ]);
    const named = (rows: ConversionRow[]) => rows.map((row) => ({ ...row, label: row.label || "Unknown" }));
    return {
      sources: mergeSources(sources, siteHost()),
      campaigns: campaigns.filter((row) => row.label).slice(0, BREAKDOWN_LIMIT),
      devices: named(devices),
      countries: named(countries),
      loyalty: visitors,
    };
  });
}

export function getVisitorSummary(
  range: Range
): Promise<AnalyticsResult<{ visitors: number; sources: ConversionRow[] }>> {
  return run(async () => {
    const values: QueryValues = {};
    const where = `${rangeCondition(range, values)} AND ${hostCondition(values)}`;
    const [totals, sources] = await Promise.all([
      hogql(
        `SELECT count(DISTINCT distinct_id) AS visitors FROM events WHERE event = '$pageview' AND ${where}`,
        values
      ),
      conversion(SOURCE_EXPRESSION, range, 200),
    ]);
    return { visitors: num(totals[0]?.visitors), sources: mergeSources(sources, siteHost()) };
  });
}

type CarResult = {
  car: string;
  visitors: number;
  clicks: number;
  carts: number;
  checkouts: number;
  orders: number;
  revenue: number;
};

export function getCarResults(range: Range): Promise<AnalyticsResult<{ since: string | null; rows: CarResult[] }>> {
  return run(async () => {
    const values: QueryValues = {};
    const paid = "event = 'order_paid' AND coalesce(toString(properties.test_mode), '') != 'true'";
    const sinceValues: QueryValues = {};
    const [rows, [first]] = await Promise.all([
      hogql(
        `SELECT
           toString(properties.car) AS car,
           uniqIf(distinct_id, event = 'view_car') AS visitors,
           uniqIf(distinct_id, event = 'select_car_product') AS clicks,
           uniqIf(distinct_id, event = 'add_to_cart') AS carts,
           uniqIf(distinct_id, event = 'begin_checkout') AS checkouts,
           countIf(event = 'order_paid') AS orders,
           sumIf(coalesce(toFloat(properties.value), 0), event = 'order_paid') AS revenue
         FROM events
         WHERE event IN ('view_car', 'select_car_product', 'add_to_cart', 'begin_checkout', 'order_paid')
           AND coalesce(toString(properties.car), '') != ''
           AND ${rangeCondition(range, values)}
           AND ((${paid}) OR (event != 'order_paid' AND ${hostCondition(values)}))
         GROUP BY car
         LIMIT 500`,
        values
      ),
      hogql(
        `SELECT toString(min(timestamp)) AS since, count() AS views
         FROM events WHERE event = 'view_car' AND ${hostCondition(sinceValues)}`,
        sinceValues
      ),
    ]);
    return {
      since: num(first?.views) > 0 ? text(first?.since, "").slice(0, 10) || null : null,
      rows: rows.map((row) => ({
        car: text(row.car, ""),
        visitors: num(row.visitors),
        clicks: num(row.clicks),
        carts: num(row.carts),
        checkouts: num(row.checkouts),
        orders: num(row.orders),
        revenue: Math.round(num(row.revenue) * 100),
      })),
    };
  });
}

async function funnel(range: Range): Promise<FunnelStep[]> {
  const values: QueryValues = {};
  const where = `${rangeCondition(range, values)} AND (event = 'order_paid' OR ${hostCondition(values)})`;
  const [row] = await hogql(
    `SELECT
       countIf(viewed) AS viewed_count,
       countIf(viewed AND generated) AS generated_count,
       countIf(viewed AND carted) AS carted_count,
       countIf(viewed AND carted AND checkout) AS checkout_count,
       countIf(viewed AND carted AND checkout AND paid) AS paid_count
     FROM (
       SELECT
         distinct_id,
         max(event = 'view_item') AS viewed,
         max(event = 'generate_artwork') AS generated,
         max(event = 'add_to_cart') AS carted,
         max(event = 'begin_checkout') AS checkout,
         max(event = 'order_paid') AS paid
       FROM events
       WHERE event IN ('view_item', 'generate_artwork', 'add_to_cart', 'begin_checkout', 'order_paid')
         AND ${where}
       GROUP BY distinct_id
     )`,
    values
  );
  const viewed = num(row?.viewed_count);
  const carted = num(row?.carted_count);
  const checkout = num(row?.checkout_count);
  return [
    { key: "viewed", label: "Viewed a product", count: viewed, base: null },
    { key: "generated", label: "Generated artwork", count: num(row?.generated_count), base: viewed, baseLabel: "of viewers" },
    { key: "carted", label: "Added to cart", count: carted, base: viewed, baseLabel: "of viewers" },
    { key: "checkout", label: "Started checkout", count: checkout, base: carted, baseLabel: "of carts" },
    { key: "paid", label: "Paid", count: num(row?.paid_count), base: checkout, baseLabel: "of checkouts" },
  ];
}

export function getVisitorAnalytics(range: Range): Promise<AnalyticsResult<VisitorAnalytics>> {
  return run(async () => {
    const values: QueryValues = {};
    const where = `${rangeCondition(range, values)} AND ${hostCondition(values)}`;
    const [totalsRows, seriesRows, pages, entryPages, referrers, countries, cities, devices, browsers, systems, steps] =
      await Promise.all([
        hogql(
          `SELECT count() AS views, count(DISTINCT distinct_id) AS visitors, count(DISTINCT properties.$session_id) AS sessions
           FROM events WHERE event = '$pageview' AND ${where}`,
          values
        ),
        hogql(
          `SELECT toDate(timestamp) AS day, count() AS views, count(DISTINCT distinct_id) AS visitors
           FROM events WHERE event = '$pageview' AND ${where}
           GROUP BY day ORDER BY day LIMIT 1000`,
          values
        ),
        breakdown("properties.$pathname", where, values),
        sessionBreakdown("properties.$pathname", where, values),
        sessionBreakdown("properties.$referring_domain", where, values, BREAKDOWN_LIMIT * 2),
        breakdown("properties.$geoip_country_name", where, values),
        breakdown(
          "if(coalesce(toString(properties.$geoip_city_name), '') = '', NULL, concat(toString(properties.$geoip_city_name), ', ', coalesce(toString(properties.$geoip_country_code), '')))",
          where,
          values
        ),
        breakdown("properties.$device_type", where, values),
        breakdown("properties.$browser", where, values),
        breakdown("properties.$os", where, values),
        funnel(range),
      ]);
    const totals = totalsRows[0] ?? {};
    return {
      totals: { views: num(totals.views), visitors: num(totals.visitors), sessions: num(totals.sessions) },
      series: seriesRows.map((row) => ({
        date: String(row.day).slice(0, 10),
        views: num(row.views),
        visitors: num(row.visitors),
      })),
      pages,
      entryPages: entryPages.map((row) => ({ ...row, label: row.label || "/" })),
      referrers: referrerRows(referrers),
      countries,
      cities,
      devices,
      browsers,
      systems,
      funnel: steps,
    };
  });
}
