import { existsSync } from "fs";
import { printifyFetch, shopPath } from "../lib/printify/client";

const WEBHOOK_PATH = "/api/webhooks/printify";

const TOPICS = [
  "order:created",
  "order:updated",
  "order:sent-to-production",
  "order:shipment:created",
  "order:shipment:delivered",
  "order:line-item:canceled",
];

type PrintifyWebhook = {
  id: string;
  topic: string;
  url: string;
  shop_id?: number;
};

const USAGE = `Usage:
  npm run printify:webhooks -- list
  npm run printify:webhooks -- register <base-url> [--dry-run]
  npm run printify:webhooks -- delete <base-url> [--dry-run]

Environment: PRINTIFY_API_KEY, PRINTIFY_SHOP_ID, and PRINTIFY_WEBHOOK_SECRET for register.
Loads ENV_FILE, .env.local or .env from the current directory when present.`;

function loadEnv() {
  const candidates = [process.env.ENV_FILE, ".env.local", ".env"].filter(
    (file): file is string => !!file
  );
  const file = candidates.find((candidate) => existsSync(candidate));
  if (file) process.loadEnvFile(file);
}

function webhookUrl(baseUrl: string): string {
  const parsed = new URL(baseUrl);
  if (parsed.protocol !== "https:") {
    throw new Error("Printify only delivers to https URLs");
  }
  return `${parsed.origin}${WEBHOOK_PATH}`;
}

async function listWebhooks(): Promise<PrintifyWebhook[]> {
  return printifyFetch<PrintifyWebhook[]>(shopPath("/webhooks.json"));
}

function printWebhooks(webhooks: PrintifyWebhook[]) {
  if (webhooks.length === 0) {
    console.log("No webhooks registered.");
    return;
  }
  for (const webhook of webhooks) {
    console.log(`${webhook.id}  ${webhook.topic.padEnd(26)}  ${webhook.url}`);
  }
}

async function register(baseUrl: string, dryRun: boolean) {
  const url = webhookUrl(baseUrl);
  const secret = process.env.PRINTIFY_WEBHOOK_SECRET;
  if (!secret) throw new Error("PRINTIFY_WEBHOOK_SECRET is not set");

  const existing = await listWebhooks();
  for (const topic of TOPICS) {
    const match = existing.find((webhook) => webhook.topic === topic && webhook.url === url);
    if (match) {
      if (dryRun) {
        console.log(`would set secret ${topic.padEnd(18)}  ${match.id}`);
        continue;
      }
      await printifyFetch(shopPath(`/webhooks/${encodeURIComponent(match.id)}.json`), {
        method: "PUT",
        body: JSON.stringify({ url, secret }),
      });
      console.log(`secret set ${topic.padEnd(24)}  ${match.id}`);
      continue;
    }
    if (dryRun) {
      console.log(`would create ${topic.padEnd(22)}  ${url}`);
      continue;
    }
    const created = await printifyFetch<PrintifyWebhook>(shopPath("/webhooks.json"), {
      method: "POST",
      body: JSON.stringify({ topic, url, secret }),
    });
    console.log(`created  ${topic.padEnd(26)}  ${created.id}`);
  }

  const others = existing.filter((webhook) => webhook.url !== url);
  if (others.length > 0) {
    console.log("\nOther webhooks on this shop (left unchanged):");
    printWebhooks(others);
  }
}

async function remove(baseUrl: string, dryRun: boolean) {
  const url = webhookUrl(baseUrl);
  const host = new URL(url).host;
  const targets = (await listWebhooks()).filter((webhook) => webhook.url === url);
  if (targets.length === 0) {
    console.log(`No webhooks point at ${url}.`);
    return;
  }
  for (const webhook of targets) {
    if (dryRun) {
      console.log(`would delete ${webhook.topic.padEnd(22)}  ${webhook.id}`);
      continue;
    }
    await printifyFetch(
      shopPath(`/webhooks/${encodeURIComponent(webhook.id)}.json?host=${encodeURIComponent(host)}`),
      { method: "DELETE" }
    );
    console.log(`deleted  ${webhook.topic.padEnd(26)}  ${webhook.id}`);
  }
}

async function main() {
  loadEnv();
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const [command, baseUrl] = args.filter((arg) => !arg.startsWith("--"));

  if (command === "list") {
    printWebhooks(await listWebhooks());
    return;
  }
  if ((command === "register" || command === "delete") && baseUrl) {
    if (command === "register") await register(baseUrl, dryRun);
    else await remove(baseUrl, dryRun);
    return;
  }
  console.log(USAGE);
  process.exitCode = 1;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
