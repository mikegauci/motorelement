// Shared layout for generation cards, gallery artwork and product prints.
// Inputs are the original transparent Generations cutout, a circular preset
// and a tightly cropped transparent title. Positive angles turn clockwise.
import sharp from "sharp";

export async function composeCarArtwork({ car, background, title, degrees = 0 }) {
  const size = 1200;
  const clear = "#0000";
  const rotated = await sharp(car).rotate(degrees, { background: clear }).png().toBuffer();
  const { data: vehicle, info } = await sharp(rotated)
    .trim({ threshold: 4 })
    .resize(914, 460, { fit: "inside" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const carTop = 927 - info.height;
  const carLeft = Math.round((size - info.width) / 2);
  const diameter = Math.round(info.width * 0.94);
  const sceneLeft = Math.round((size - diameter) / 2);
  const sceneTop = 108;
  const scene = await sharp(background)
    .trim({ threshold: 1 })
    .resize(diameter, diameter, { fit: "fill" })
    .ensureAlpha()
    .raw()
    .toBuffer();

  // Stop each column at the upper silhouette. A rectangular crop leaks
  // scenery under angled bumpers and through wheel gaps.
  for (let x = 0; x < diameter; x++) {
    const column = sceneLeft + x - carLeft;
    let y = 0;
    while (y < info.height && vehicle[4 * (y * info.width + column) + 3] < 160) y++;
    const stop = y === info.height ? 0 : Math.max(0, carTop + y - sceneTop - 1);
    for (let row = stop; row < diameter; row++) scene[4 * (row * diameter + x) + 3] = 0;
  }

  const label = await sharp(title).resize(846, 112, { fit: "inside" }).png().toBuffer({ resolveWithObject: true });
  return sharp({ create: { width: size, height: size, channels: 4, background: clear } })
    .composite([
      { input: scene, raw: { width: diameter, height: diameter, channels: 4 }, left: sceneLeft, top: sceneTop },
      { input: vehicle, raw: { width: info.width, height: info.height, channels: 4 }, left: carLeft, top: carTop },
      { input: label.data, left: Math.round((size - label.info.width) / 2), top: 962 },
    ])
    .png()
    .toBuffer();
}
