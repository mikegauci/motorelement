const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = "G-FIXTURE";
delete process.env.NEXT_PUBLIC_POSTHOG_KEY;
const DISABLED = "ga-disable-G-FIXTURE";
const stubs = path.resolve(__dirname, "support/nextStubs.cjs");

function browser({ cookies = {}, pathname = "/", internal = false } = {}) {
  const jar = new Map(Object.entries({ session: "keep", ...cookies }));
  const scripts = [];
  const requests = [];
  const removed = [];
  const storage = new Map(internal ? [["me_internal", "1"]] : []);
  globalThis.window = Object.assign(new EventTarget(), {
    location: { protocol: "https:", hostname: "www.shop.example", origin: "https://www.shop.example", pathname },
    localStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
    fetch: async (url) => {
      requests.push(String(url));
      return new Response("sent");
    },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  });
  globalThis.document = {
    title: "Page",
    get cookie() {
      return [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
    },
    set cookie(text) {
      const [pair, ...attributes] = text.split("; ");
      const [name, value] = pair.split("=");
      if (!attributes.includes("Max-Age=0")) return void jar.set(name, value);
      removed.push([name, attributes.find((attribute) => attribute.startsWith("Domain="))?.slice(7) ?? ""]);
      jar.delete(name);
    },
    createElement: () => ({}),
    head: { appendChild: (script) => scripts.push(script.src) },
  };
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { sendBeacon: (url) => requests.push(String(url)) > 0 },
  });
  const load = require("jiti")(__filename, {
    cache: false,
    requireCache: false,
    alias: { "posthog-js": stubs, "@": path.resolve(__dirname, "..") },
  });
  const consent = load("../lib/analytics/consent");
  const ga = load("../lib/analytics/ga");
  window.addEventListener(consent.CONSENT_CHANGE_EVENT, () => ga.syncGoogleAnalytics());
  const sent = () => (window.dataLayer ?? []).map((entry) => Array.from(entry));
  return { jar, scripts, requests, removed, sent, events: () => sent().filter(([type]) => type === "event").map(([, name]) => name), ...consent, ...ga };
}

test.afterEach(() => {
  delete globalThis.window;
  delete globalThis.document;
});

test("before a choice, Google Analytics starts with its cookies on and ads off", () => {
  const page = browser();
  page.trackPageView();
  page.trackEvent("view_item", { value: 1 });
  assert.deepEqual(page.scripts, ["https://www.googletagmanager.com/gtag/js?id=G-FIXTURE"]);
  assert.deepEqual(page.sent()[0], ["consent", "default", { analytics_storage: "granted", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" }]);
  const config = page.sent().find(([type]) => type === "config")[2];
  assert.deepEqual([config.allow_google_signals, config.allow_ad_personalization_signals], [false, false]);
  assert.deepEqual(page.events(), ["page_view", "view_item"]);
  assert.equal(window[DISABLED], false);
  assert.equal(page.readConsent(), null);
});

test("closing the first banner counts as Accept", () => {
  const page = browser();
  const choices = [];
  window.addEventListener(page.CONSENT_CHANGE_EVENT, (event) => choices.push(event.detail));
  page.acceptUnlessChosen();
  assert.equal(page.readConsent(), "accepted");
  assert.deepEqual(choices, ["accepted"]);
});

test("Accept keeps it on without loading it twice", () => {
  const page = browser();
  page.trackPageView();
  page.writeConsent("accepted");
  page.trackEvent("add_to_cart");
  assert.equal(page.scripts.length, 1);
  assert.deepEqual(page.events(), ["page_view", "add_to_cart"]);
});

test("Reject stops it at once and deletes only its cookies", () => {
  const page = browser({ cookies: { _ga: "GA1.1.1", _ga_FIXTURE: "GS1", _gallery: "keep" } });
  page.trackPageView();
  page.writeConsent("rejected");
  page.trackEvent("add_to_cart");
  page.trackPageView();
  assert.equal(window[DISABLED], true);
  assert.deepEqual(page.events(), ["page_view"]);
  assert.deepEqual([...page.jar.keys()].sort(), ["_gallery", "me_consent", "session"]);
  assert.deepEqual(page.removed.filter(([name]) => name === "_ga").map(([, domain]) => domain), ["", "www.shop.example", "shop.example", "example"]);
});

test("hits Google queued before Reject are dropped, and other requests are untouched", async () => {
  const page = browser();
  const hit = "https://region1.google-analytics.com/g/collect?v=2";
  const others = ["/m-relay/e/", "https://google-analytics.com.example/g/collect"];
  page.trackPageView();
  await window.fetch(hit);
  navigator.sendBeacon(hit);
  assert.deepEqual(page.requests, [hit, hit]);

  page.writeConsent("rejected");
  page.requests.length = 0;
  assert.equal((await window.fetch(hit)).status, 204);
  assert.equal(navigator.sendBeacon("https://www.google-analytics.com/g/collect"), true);
  for (const url of others) assert.equal(await (await window.fetch(url)).text(), "sent");
  assert.deepEqual(page.requests, others);

  page.writeConsent("accepted");
  await window.fetch(hit);
  assert.equal(page.requests.at(-1), hit);
});

test("after Reject it never loads on later pages", () => {
  const page = browser({ cookies: { me_consent: "rejected" } });
  page.trackPageView();
  page.trackEvent("view_item");
  assert.deepEqual(page.scripts, []);
  assert.equal(window.gtag, undefined);
});

test("Accept after Reject turns it back on", () => {
  const same = browser();
  same.trackPageView();
  same.writeConsent("rejected");
  same.writeConsent("accepted");
  same.trackPageView();
  assert.equal(window[DISABLED], false);
  assert.deepEqual(same.events(), ["page_view", "page_view"]);
  assert.equal(same.scripts.length, 1);

  const later = browser({ cookies: { me_consent: "rejected" } });
  later.trackPageView();
  later.writeConsent("accepted");
  assert.equal(later.scripts.length, 1);
});

test("closing a reopened banner keeps the earlier choice", () => {
  for (const choice of ["rejected", "accepted"]) {
    const page = browser({ cookies: { me_consent: choice } });
    const changes = [];
    window.addEventListener(page.CONSENT_CHANGE_EVENT, () => changes.push(1));
    page.acceptUnlessChosen();
    assert.equal(page.readConsent(), choice);
    assert.deepEqual(changes, []);
  }
});

test("a choice in one tab reaches the other open tabs", async () => {
  const page = browser();
  const heard = new Promise((resolve) => {
    const stop = page.onConsentFromOtherTab(() => {
      stop();
      resolve(page.readConsent());
    });
  });
  page.writeConsent("rejected");
  assert.equal(await heard, "rejected");
});

test("staff browsers, admin and private pages stay out", () => {
  const pages = [
    { internal: true },
    { internal: true, cookies: { me_consent: "accepted" } },
    ...["/admin/orders", "/auth/confirm", "/s/abcDEF123456", "/api/checkout", "/gift-cards/print", "/gifts/reminders", "/creators/paypal"].map((pathname) => ({ pathname })),
  ];
  for (const options of pages) {
    const page = browser(options);
    page.trackPageView();
    page.trackEvent("view_item");
    assert.deepEqual(page.scripts, [], JSON.stringify(options));
  }
  const page = browser();
  page.trackPageView();
  window.location.pathname = "/gifts/reminders";
  page.trackPageView();
  assert.equal(window[DISABLED], true);
  assert.deepEqual(page.events(), ["page_view"]);
});

test("consent subscribers follow remote rejection, foreground changes and local choices exactly once", async () => {
  const page = browser({ cookies: { me_consent: "accepted" } });
  const visibility = new EventTarget();
  document.addEventListener = visibility.addEventListener.bind(visibility);
  document.removeEventListener = visibility.removeEventListener.bind(visibility);
  const changes = [];
  const remote = new BroadcastChannel(page.CONSENT_CHANGE_EVENT);
  let heard;
  const received = new Promise(resolve => { heard = resolve; });
  const stop = page.subscribeConsent(choice => { changes.push(choice); heard(); });
  try {
    page.jar.set("me_consent", "rejected");
    remote.postMessage("rejected");
    await received;
    visibility.dispatchEvent(new Event("visibilitychange"));
    page.jar.set("me_consent", "accepted");
    window.dispatchEvent(new Event("pageshow"));
    page.writeConsent("rejected");
    assert.deepEqual(changes, ["rejected", "accepted", "rejected"]);
  } finally {
    stop();
    remote.close();
  }
  page.writeConsent("accepted");
  assert.equal(changes.length, 3);
});
