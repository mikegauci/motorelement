const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const PRODUCT = "/product/custom-car-t-shirt";

function visit(t, { page = PRODUCT, consent = "accepted", eligible = async () => true } = {}) {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  let cookie = consent ? `me_consent=${consent}` : "";
  globalThis.document = {
    body: { dataset: {} },
    get cookie() {
      return cookie;
    },
  };
  t.after(() => delete globalThis.document);
  for (const file of ["designActivity", "offerTiming"]) {
    delete require.cache[path.resolve(__dirname, `../lib/conversion/${file}.ts`)];
  }
  const load = require("jiti")(__filename, {
    cache: false,
    alias: { "@": path.resolve(__dirname, "..") },
  });
  const activity = load("../lib/conversion/designActivity");
  const { createOfferTiming } = load("../lib/conversion/offerTiming");
  const state = { opened: 0, skipped: 0, checks: 0, answered: false };
  const timing = createOfferTiming({
    isAnswered: () => state.answered,
    checkEligible: () => {
      state.checks += 1;
      return eligible();
    },
    onOpen: () => (state.opened += 1),
    onIneligible: () => (state.skipped += 1),
  });
  timing.visit(page);
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  return {
    state,
    timing,
    setDesigning: activity.setDesigning,
    settle,
    async pass(ms) {
      t.mock.timers.tick(ms);
      await settle();
    },
    async trigger() {
      void timing.request();
      await settle();
    },
    async choose(choice) {
      cookie = `me_consent=${choice}`;
      timing.retry();
      await settle();
    },
    async leaveFor(next) {
      activity.setDesigning(false);
      timing.visit(next);
      await settle();
    },
  };
}

test("someone only looking at a product page still gets the offer", async (t) => {
  const page = visit(t);
  await page.trigger();
  assert.deepEqual(page.state, { opened: 1, skipped: 0, checks: 1, answered: false });
  await page.trigger();
  assert.equal(page.state.opened, 1);
});

test("neither the timer nor exit intent opens it during a design", async (t) => {
  const page = visit(t);
  page.setDesigning(true);
  await page.trigger();
  await page.trigger();
  await page.pass(60_000);
  assert.deepEqual(page.state, { opened: 0, skipped: 0, checks: 0, answered: false });
});

test("a cookie choice during a design does not open a waiting offer", async (t) => {
  const page = visit(t, { consent: null });
  await page.trigger();
  page.setDesigning(true);
  await page.choose("accepted");
  await page.pass(60_000);
  assert.equal(page.state.opened, 0);
});

test("a cookie choice while only looking opens a waiting offer at once", async (t) => {
  const page = visit(t, { consent: null });
  await page.trigger();
  assert.equal(page.state.opened, 0);
  await page.choose("rejected");
  assert.equal(page.state.opened, 1);
});

test("starting a design during the eligibility check holds the offer back without using it up", async (t) => {
  let answer;
  const page = visit(t, { eligible: () => new Promise((resolve) => (answer = resolve)) });
  await page.pass(6000);
  await page.trigger();
  page.setDesigning(true);
  answer(true);
  await page.settle();
  assert.deepEqual([page.state.opened, page.state.skipped], [0, 0]);

  await page.leaveFor("/");
  await page.pass(5000);
  answer(true);
  await page.settle();
  assert.deepEqual([page.state.opened, page.state.checks], [1, 2]);
});

test("reaching the cart during the eligibility check holds the offer back", async (t) => {
  let answer;
  const page = visit(t, { page: "/", eligible: () => new Promise((resolve) => (answer = resolve)) });
  await page.trigger();
  await page.leaveFor("/cart");
  answer(true);
  await page.settle();
  assert.equal(page.state.opened, 0);
});

test("a held offer opens five seconds after leaving for a calm page", async (t) => {
  const page = visit(t);
  page.setDesigning(true);
  await page.trigger();
  await page.leaveFor("/products");
  await page.pass(4999);
  assert.equal(page.state.opened, 0);
  await page.pass(1);
  assert.equal(page.state.opened, 1);
});

test("the first timer or exit intent also waits five seconds after a design", async (t) => {
  const page = visit(t);
  page.setDesigning(true);
  await page.leaveFor("/");
  await page.pass(1000);
  await page.trigger();
  assert.equal(page.state.opened, 0);
  await page.pass(4000);
  assert.equal(page.state.opened, 1);
});

test("moving on restarts the five seconds, and the cart and another design keep it waiting", async (t) => {
  const page = visit(t);
  page.setDesigning(true);
  await page.trigger();
  await page.leaveFor("/cart");
  await page.pass(20_000);
  await page.leaveFor(PRODUCT);
  page.setDesigning(true);
  await page.pass(20_000);
  await page.leaveFor("/products");
  await page.pass(4000);
  await page.leaveFor("/cars");
  await page.pass(4999);
  assert.equal(page.state.opened, 0);
  await page.pass(1);
  assert.equal(page.state.opened, 1);
});

test("without a design, a waiting offer opens on the next page as before", async (t) => {
  const page = visit(t, { page: "/cart" });
  await page.trigger();
  assert.equal(page.state.opened, 0);
  await page.leaveFor("/");
  assert.equal(page.state.opened, 1);
});

test("a dismissed or ineligible visitor is never shown the held offer", async (t) => {
  const dismissed = visit(t);
  dismissed.setDesigning(true);
  await dismissed.trigger();
  dismissed.state.answered = true;
  await dismissed.leaveFor("/");
  await dismissed.pass(5000);
  assert.deepEqual([dismissed.state.opened, dismissed.state.checks], [0, 0]);
  t.mock.timers.reset();

  const customer = visit(t, { eligible: async () => false });
  await customer.trigger();
  assert.deepEqual([customer.state.opened, customer.state.skipped], [0, 1]);
});
