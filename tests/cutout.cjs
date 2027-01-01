const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const sharp = require("sharp");

const load = require("jiti")(__filename, { alias: { "@": path.resolve(__dirname, "..") } });
const { makeCutout } = load("../lib/image/cutout");

const SIZE = 100;
const BODY = { x: 10, y: 10, width: 80, height: 80 };
const GAP = { x: 20, y: 20, width: 12, height: 12 };
const WINDOW = { x: 60, y: 20, width: 12, height: 12 };

const rect = ({ x, y, width, height }, fill) =>
  `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}"/>`;
const picture = (background, ...shapes) =>
  sharp(Buffer.from(`<svg width="${SIZE}" height="${SIZE}">${rect({ x: 0, y: 0, width: SIZE, height: SIZE }, background)}${shapes.join("")}</svg>`))
    .png()
    .toBuffer();

const car = (body) => picture("#fff", rect(BODY, "#111"), rect({ x: 14, y: 40, width: 72, height: 46 }, body), rect(GAP, "#fff"), rect(WINDOW, "#fff"));
const mask = (...holes) => picture("#000", rect(BODY, "#fff"), ...holes.map((hole) => rect(hole, "#000")));

async function cutout(body, masks) {
  const png = await makeCutout(await car(body), { masksPromise: Promise.resolve(masks) });
  const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  const alphaAt = ({ x, y, width, height }) =>
    data[((y - BODY.y + height / 2) * info.width + (x - BODY.x + width / 2)) * 4 + 3];
  return { gap: alphaAt(GAP), window: alphaAt(WINDOW) };
}

const none = { light: null, light2k: null, heavy: null, dynamic: null };

test("a gap only the dynamic mask sees is cleared and the window highlight stays", async () => {
  const result = await cutout("#111", { ...none, light: await mask(), light2k: await mask(GAP, WINDOW), heavy: await mask(), dynamic: await mask(GAP) });
  assert.deepEqual(result, { gap: 0, window: 255 });
});

test("the 2K and heavy masks must agree before they clear a gap", async () => {
  const result = await cutout("#111", { ...none, light: await mask(), light2k: await mask(GAP, WINDOW), heavy: await mask(GAP), dynamic: await mask() });
  assert.deepEqual(result, { gap: 0, window: 255 });
});

test("white and light cars only use the light mask", async () => {
  const detail = { light2k: await mask(GAP, WINDOW), heavy: await mask(GAP, WINDOW), dynamic: await mask(GAP, WINDOW) };
  assert.deepEqual(await cutout("#e8e8e8", { ...detail, light: await mask() }), { gap: 255, window: 255 });
  assert.deepEqual(await cutout("#e8e8e8", { ...detail, light: await mask(GAP) }), { gap: 0, window: 255 });
});

test("missing masks never clear anything and one missing mask does not stop the others", async () => {
  assert.deepEqual(await cutout("#111", none), { gap: 255, window: 255 });
  assert.deepEqual(await cutout("#111", { ...none, dynamic: await mask(GAP) }), { gap: 0, window: 255 });
});
