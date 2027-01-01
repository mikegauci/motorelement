const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const load = require("jiti")(__filename, { alias: { "@": path.resolve(__dirname, "..") } });
const { clampCarRotation, parseLevelRotation, rotatedBounds, turnBetween } = load("../lib/shop/carRotation");
const { parseCarTags } = load("../lib/shop/recommendations");

const answer = (level_direction, level_degrees, level_confidence = "high") => ({ level_direction, level_degrees, level_confidence });

test("clockwise turns right and counterclockwise turns left", () => {
  assert.equal(parseLevelRotation(answer("clockwise", 18)), 18);
  assert.equal(parseLevelRotation(answer("counterclockwise", "12")), -12);
});

test("a level or nearly level car is not turned", () => {
  assert.equal(parseLevelRotation(answer("none", 0)), 0);
  assert.equal(parseLevelRotation(answer("clockwise", 2)), 0);
});

test("unsure, extreme, broken and missing answers give no angle", () => {
  assert.equal(parseLevelRotation(answer("clockwise", 18, "low")), null);
  assert.equal(parseLevelRotation(answer("clockwise", 40)), null);
  assert.equal(parseLevelRotation(answer("clockwise", -18)), null);
  assert.equal(parseLevelRotation(answer("clockwise", "lots")), null);
  assert.equal(parseLevelRotation(answer("clockwise", null)), null);
  assert.equal(parseLevelRotation(answer("sideways", 10)), null);
  assert.equal(parseLevelRotation({}), null);
});

test("the angle survives being saved with the tags and old tags still load", () => {
  const fresh = parseCarTags({ origin: "us", era: "retro", ...answer("clockwise", 18) });
  assert.equal(fresh.levelRotation, 18);
  assert.equal(parseCarTags(JSON.parse(JSON.stringify(fresh))).levelRotation, 18);
  assert.equal(parseCarTags({ origin: "us", era: "retro" }).levelRotation, null);
});

test("angles are whole numbers within 45 degrees", () => {
  assert.equal(clampCarRotation(99), 45);
  assert.equal(clampCarRotation(-99), -45);
  assert.equal(clampCarRotation(7.4), 7);
  assert.equal(clampCarRotation(NaN), 0);
  assert.ok(Object.is(clampCarRotation(-0.2), 0));
});

test("a turned car is measured by its outline", () => {
  const diamond = [50, 0, 100, 50, 50, 100, 0, 50];
  const side = Math.hypot(50, 50);
  const turned = rotatedBounds(diamond, 45);
  assert.ok(Math.abs(turned.w - side) < 1e-9);
  assert.ok(Math.abs(turned.h - side) < 1e-9);
  const same = rotatedBounds(diamond, 0);
  assert.deepEqual([same.minX, same.minY, same.w, same.h], [0, 0, 100, 100]);
});

test("dragging the dot measures the turn around the car, also past the left side", () => {
  const near = (value, expected) => assert.ok(Math.abs(value - expected) < 1e-9);
  near(turnBetween({ x: 10, y: 0 }, { x: 0, y: 10 }), 90);
  near(turnBetween({ x: 10, y: 0 }, { x: 0, y: -10 }), -90);
  near(turnBetween({ x: -10, y: 10 }, { x: -10, y: -10 }), 90);
  near(turnBetween({ x: -10, y: -10 }, { x: -10, y: 10 }), -90);
});
