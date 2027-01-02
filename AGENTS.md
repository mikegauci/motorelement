<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Car gallery artwork

Use the approved Camaro layouts in `public/images/cars/camaro-*.webp` and the shared `composeCarArtwork` helper in `scripts/car-artwork.mjs` for new gallery cards and matching product prints. Use the existing transparent cutouts from Generations. Check the actual model and generation visually.

- Prefer a low side or front three-quarter view. Adjust rotation individually so the car looks planted, retaining natural perspective and wheel shape. Keep the scene and type upright.
- Center the circular scene and car on the same axis. Match the circle to about 94% of the car width. Keep the car low with a visible skyline above its roof. Mask the scene at the car silhouette so it never shows below the vehicle.
- Use a complementary solid field, bold contrasting title close below the car, and even breathing room. Center the 1200px square design on a 1600 × 1200 field for the gallery. Check the square mobile crop and 4:3 view.
- Reuse the same composition on products, using contrasting ink for the substrate. Show the separate manufacturer badge on the wearer's left chest and full art on the back of lifestyle mockups.
