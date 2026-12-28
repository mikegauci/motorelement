const http = require("node:http");

const RELATIONS = {
  gift_card_purchases: {
    gift_cards: "(select row_to_json(e) from (select COLS from public.gift_cards j where j.id = t.gift_card_id) e)",
    gift_card_emails:
      "(select coalesce(json_agg(e), '[]') from (select COLS from public.gift_card_emails j where j.purchase_id = t.id order by j.created_at desc) e)",
  },
  referrals: {
    referral_links: "(select row_to_json(e) from (select COLS from public.referral_links j where j.id = t.link_id) e)",
    orders: "(select row_to_json(e) from (select COLS from public.orders j where j.id = t.order_id) e)",
    gift_cards: "(select row_to_json(e) from (select COLS from public.gift_cards j where j.id = t.gift_card_id) e)",
  },
  customers_corner_owners: {
    customers: "(select row_to_json(e) from (select COLS from public.customers j where j.id = t.customer_id) e)",
  },
  gift_reminder_subscribers: {
    gift_reminder_dates:
      "(select coalesce(json_agg(e), '[]') from (select COLS from public.gift_reminder_dates j where j.subscriber_id = t.id) e)",
  },
  gift_reminder_dates: {
    gift_reminder_subscribers:
      "(select row_to_json(e) from (select COLS from public.gift_reminder_subscribers j where j.id = t.subscriber_id) e)",
  },
  orders: {
    order_items:
      "(select coalesce(json_agg(e), '[]') from (select COLS from public.order_items j where j.order_id = t.id) e)",
  },
  gift_cards: {
    customers: "(select row_to_json(e) from (select COLS from public.customers j where j.id = t.customer_id) e)",
    gift_card_purchases:
      "(select row_to_json(e) from (select COLS from public.gift_card_purchases j where j.gift_card_id = t.id) e)",
  },
};
const LIST_FUNCTIONS = ["referral_orders_to_settle", "creator_orders_to_settle", "creator_balances", "creator_click_totals", "list_shared_designs", "shared_design_totals", "shared_design_sources", "orphaned_shared_pictures", "customers_corner_brands", "orphaned_corner_previews", "due_corner_fees", "corner_fee_totals", "corner_balances", "corner_design_sales", "corner_orders_to_settle", "corner_credits_to_settle"];
const OPERATORS = { eq: "=", neq: "<>", lt: "<", lte: "<=", gt: ">", gte: ">=", ilike: "ilike" };

const literal = (value) => {
  if (value === null) return "null";
  return `'${String(typeof value === "object" ? JSON.stringify(value) : value).replaceAll("'", "''")}'`;
};

function identifier(name) {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`Unsupported name: ${name}`);
  return name;
}

function splitTop(text) {
  const parts = [];
  let depth = 0;
  let quoted = false;
  let current = "";
  for (const char of text) {
    if (char === '"') quoted = !quoted;
    if (!quoted && char === "(") depth += 1;
    if (!quoted && char === ")") depth -= 1;
    if (char === "," && depth === 0 && !quoted) {
      parts.push(current);
      current = "";
    } else current += char;
  }
  return current ? [...parts, current] : parts;
}

const unquote = (value) => (/^".*"$/s.test(value) ? value.slice(1, -1).replace(/\\(.)/g, "$1") : value);

function condition(column, expression) {
  if (expression.startsWith("not.")) return `not (${condition(column, expression.slice(4))})`;
  const dot = expression.indexOf(".");
  const operator = expression.slice(0, dot);
  const value = expression.slice(dot + 1);
  const name = `t.${identifier(column)}`;
  if (operator === "is") return `${name} is ${identifier(value)}`;
  if (operator === "in") return `${name} in (${splitTop(value.slice(1, -1)).map((item) => literal(unquote(item))).join(",") || "null"})`;
  if (!OPERATORS[operator]) throw new Error(`Unsupported operator: ${operator}`);
  const plain = unquote(value);
  return `${name} ${OPERATORS[operator]} ${literal(operator === "ilike" ? plain.replaceAll("*", "%") : plain)}`;
}

function group(text, joiner) {
  const parts = splitTop(text.slice(1, -1)).map((part) => {
    if (part.startsWith("and(")) return group(part.slice(3), " and ");
    if (part.startsWith("or(")) return group(part.slice(2), " or ");
    const dot = part.indexOf(".");
    return condition(part.slice(0, dot), part.slice(dot + 1));
  });
  return `(${parts.join(joiner)})`;
}

function columns(table, select) {
  return splitTop(select || "*").map((part) => {
    const embed = /^(?:(\w+):)?(\w+)\((.*)\)$/s.exec(part);
    if (!embed) return part === "*" ? "t.*" : `t.${identifier(part)}`;
    const relation = RELATIONS[table]?.[embed[2]];
    if (!relation) throw new Error(`Unsupported relation: ${table}.${embed[2]}`);
    const inner = splitTop(embed[3]).map((name) => (name === "*" ? "j.*" : `j.${identifier(name)}`));
    return `${relation.replace("COLS", inner.join(","))} as ${embed[1] ?? embed[2]}`;
  });
}

function where(params) {
  const conditions = [];
  for (const [key, value] of params) {
    if (["select", "order", "limit", "offset", "columns", "on_conflict"].includes(key) || key.endsWith(".order")) continue;
    conditions.push(key === "or" ? group(value, " or ") : condition(key, value));
  }
  return conditions.length ? ` where ${conditions.join(" and ")}` : "";
}

function statement(method, table, params, body, prefer) {
  const name = `public.${identifier(table)}`;
  const output = columns(table, params.get("select")).join(",");
  if (method === "GET" || method === "HEAD") {
    const order = params.get("order");
    const sort = order
      ? ` order by ${order.split(",").map((item) => {
          const [column, ...rest] = item.split(".");
          return `t.${identifier(column)} ${rest.includes("desc") ? "desc" : "asc"}`;
        }).join(",")}`
      : "";
    const limit = params.get("limit") ? ` limit ${Number(params.get("limit"))}` : "";
    const offset = params.get("offset") ? ` offset ${Number(params.get("offset"))}` : "";
    return `select coalesce(json_agg(r), '[]') from (select ${output} from ${name} t${where(params)}${sort}${limit}${offset}) r`;
  }
  let change;
  if (method === "POST") {
    const rows = Array.isArray(body) ? body : [body];
    const names = Object.keys(rows[0]).map(identifier).join(",");
    const target = params.get("on_conflict") ?? "id";
    const key = target.split(",").map(identifier).join(",");
    const conflict = prefer.includes("resolution=ignore-duplicates")
      ? ` on conflict (${key}) do nothing`
      : prefer.includes("resolution=merge-duplicates")
        ? ` on conflict (${key}) do update set ${Object.keys(rows[0]).map((column) => `${column}=excluded.${column}`).join(",")}`
        : "";
    change = `insert into ${name} as t (${names}) select ${names} from json_populate_recordset(null::${name}, ${literal(JSON.stringify(rows))})${conflict}`;
  } else if (method === "PATCH") {
    const sets = Object.entries(body).map(([key, value]) => `${identifier(key)}=${Array.isArray(value) ? `(json_populate_record(null::${name}, ${literal(JSON.stringify({ [key]: value }))})).${identifier(key)}` : literal(value)}`);
    change = `update ${name} t set ${sets.join(",")}${where(params)}`;
  } else change = `delete from ${name} t${where(params)}`;
  return prefer.includes("return=representation")
    ? `with r as (${change} returning ${output}) select coalesce(json_agg(r), '[]') from r`
    : change;
}

function rpc(name, args) {
  const named = Object.entries(args).map(([key, value]) => `${identifier(key)}=>${literal(Array.isArray(value) && typeof value[0] !== "object" ? `{${value.join(",")}}` : value)}`);
  const output = LIST_FUNCTIONS.includes(name) ? "coalesce(json_agg(r), '[]')" : "to_json(r)";
  return `select ${output} from public.${identifier(name)}(${named.join(",")}) r`;
}

function failure(error) {
  const [, code, message] = /ERROR:\s+(\w{5}): (.*)/.exec(error.message) ?? [null, "XX000", error.message];
  return { status: code === "23505" ? 409 : code === "42501" ? 403 : 400, body: { code, message, details: null, hint: null } };
}

async function handleRest(sql, { method, url, headers, body }) {
  const { pathname, searchParams } = new URL(url, "http://localhost");
  const target = pathname.replace("/rest/v1/", "");
  const prefer = headers.prefer ?? "";
  try {
    if (target.startsWith("rpc/")) {
      return { status: 200, body: JSON.parse((await sql(rpc(target.slice(4), body ?? {}))) || "null") };
    }
    const out = await sql(statement(method, target, searchParams, body, prefer));
    const rows = out ? JSON.parse(out) : null;
    const extra = prefer.includes("count=exact")
      ? { "content-range": `0-0/${await sql(`select count(*) from public.${identifier(target)} t${where(searchParams)}`)}` }
      : {};
    if (!(headers.accept ?? "").includes("vnd.pgrst.object")) return { status: rows ? 200 : 204, body: rows, headers: extra };
    if (rows?.length === 1) return { status: 200, body: rows[0], headers: extra };
    return { status: 406, body: { code: "PGRST116", message: "Expected one row", details: `The result contains ${rows?.length ?? 0} rows`, hint: null } };
  } catch (error) {
    return failure(error);
  }
}

async function readBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks);
}

function startRestServer(sql) {
  const server = http.createServer(async (request, response) => {
    const raw = (await readBody(request)).toString();
    const result = await handleRest(sql, {
      method: request.method,
      url: request.url,
      headers: request.headers,
      body: raw ? JSON.parse(raw) : null,
    });
    response.writeHead(result.status, { "content-type": "application/json", ...result.headers });
    response.end(result.status === 204 ? undefined : JSON.stringify(result.body));
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () =>
      resolve({ url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() })
    );
  });
}

module.exports = { handleRest, readBody, startRestServer };
