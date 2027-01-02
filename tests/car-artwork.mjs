import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { composeCarArtwork } from "../scripts/car-artwork.mjs";

const block = (width, height, background) =>
  sharp({ create: { width, height, channels: 4, background } }).png().toBuffer();

test("car cards center the scene and hide it below an angled car", async () => {
  const image = await composeCarArtwork({
    car: await block(800, 240, "red"),
    background: await block(800, 800, "blue"),
    title: await block(400, 60, "green"),
    degrees: 8,
  });
  const { data, info } = await sharp(image).raw().toBuffer({ resolveWithObject: true });
  assert.equal(info.width, 1200);
  assert.equal(info.height, 1200);
  const channel = (x, y, c) => data[(y * info.width + x) * 4 + c];
  const visible = (x, y) => channel(x, y, 3) > 128;
  const span = (y) => Array.from({ length: info.width }, (_, x) => x).filter(x => visible(x, y));
  const scene = span(200);
  assert.ok(Math.abs(scene.length - 914 * 0.94) < 2);
  for (const row of [scene, span(990)]) assert.ok(Math.abs(row[0] + row.at(-1) - 1199) <= 1);
  for (const x of scene) {
    let hitCar = false;
    for (let y = 200; y < 962; y++) {
      if (channel(x, y, 0) > 200 && visible(x, y)) hitCar = true;
      if (hitCar && visible(x, y)) assert.ok(channel(x, y, 2) < 128);
    }
    assert.ok(hitCar);
  }
  assert.equal(span(940).length, 0);
});
