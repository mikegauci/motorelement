import assert from "node:assert/strict";
import { resolve } from "node:path";
import createJiti from "jiti";
import type { CarTags } from "../lib/shop/recommendations";

const load = createJiti(__filename, { alias: { "@": resolve(__dirname, "..") } });
const { BACKGROUND_PRESETS, FLAG_PRESETS, badgePresets }: typeof import("../components/shop/customizer/constants") = load(
  "../components/shop/customizer/constants"
);
const { rankPresetIds, parseCarTags, suggestedEmblems }: typeof import("../lib/shop/recommendations") = load("../lib/shop/recommendations");

const presetIds = BACKGROUND_PRESETS.map((p) => p.id);
const nameOf = (id: string) => BACKGROUND_PRESETS.find((p) => p.id === id)?.name ?? id;

function car(origin: CarTags["origin"], era: CarTags["era"], body: CarTags["body"]): CarTags {
  return { make: null, origin, era, body, bodyColor: "", bodyColorHex: null, levelRotation: null };
}

const cases: { label: string; tags: CarTags; expected: string[] }[] = [
  {
    label: "Modern Supra",
    tags: car("jdm", "modern", "sports"),
    expected: ["Mount Fuji", "Eternal Path", "Touge", "Wangan", "Daikouku", "Godzilla", "Sakura", "Retrowave"],
  },
  {
    label: "AE86",
    tags: car("jdm", "retro", "sports"),
    expected: ["Retrowave", "Mount Fuji", "Synthwave", "Eternal Path", "Vaporwave", "Touge", "Cyberpunk", "Wangan"],
  },
  {
    label: "'69 Mustang",
    tags: car("us", "classic", "sports"),
    expected: ["Synthwave", "Retrowave", "Miami", "Vaporwave", "Daytona Beach", "Cyberpunk", "Las Vegas", "Dystopia"],
  },
  {
    label: "Modern Mustang",
    tags: car("us", "modern", "sports"),
    expected: ["Miami", "Daytona Beach", "Las Vegas", "New York", "Synthwave", "Retrowave"],
  },
  {
    label: "Bronco (modern)",
    tags: car("us", "modern", "offroad"),
    expected: ["Miami", "Daytona Beach", "Retrowave", "Las Vegas", "Mountain Pass", "New York", "Forest", "Synthwave"],
  },
  {
    label: "Bronco (classic)",
    tags: car("us", "classic", "offroad"),
    expected: ["Miami", "Daytona Beach", "Synthwave", "Retrowave", "Las Vegas", "Mountain Pass", "Vaporwave", "New York"],
  },
  {
    label: "Land Cruiser (modern)",
    tags: car("jdm", "modern", "offroad"),
    expected: ["Retrowave", "Mount Fuji", "Mountain Pass", "Eternal Path", "Daytona Beach", "Touge", "Forest", "Wangan"],
  },
  {
    label: "Jimny (modern)",
    tags: car("jdm", "modern", "offroad"),
    expected: ["Retrowave", "Mount Fuji", "Mountain Pass", "Eternal Path", "Daytona Beach", "Touge", "Forest", "Wangan"],
  },
  {
    label: "E30 BMW",
    tags: car("euro", "retro", "sedan"),
    expected: ["Retrowave", "Synthwave", "London", "Vaporwave", "Racetrack", "Cyberpunk", "Mountain Pass", "Dystopia"],
  },
  {
    label: "Classic 911",
    tags: car("euro", "classic", "sports"),
    expected: ["Retrowave", "Synthwave", "London", "Vaporwave", "Racetrack", "Cyberpunk", "Mountain Pass", "Dystopia"],
  },
  {
    label: "Modern Golf",
    tags: car("euro", "modern", "other"),
    expected: ["London", "Racetrack", "Mountain Pass", "Forest", "Eternal Path", "Retrowave", "Synthwave"],
  },
  {
    label: "Old tag without body (JDM retro)",
    tags: car("jdm", "retro", null),
    expected: ["Retrowave", "Mount Fuji", "Synthwave", "Eternal Path", "Vaporwave", "Touge", "Cyberpunk", "Wangan"],
  },
  {
    label: "Other origin, classic",
    tags: car("other", "classic", "sports"),
    expected: ["Retrowave", "Synthwave", "Vaporwave", "Cyberpunk", "Dystopia"],
  },
  {
    label: "Other origin, off-road, modern",
    tags: car("other", "modern", "offroad"),
    expected: ["Mountain Pass", "Daytona Beach", "Forest", "Sand Dunes", "Miami", "Retrowave"],
  },
  {
    label: "Other origin, modern",
    tags: car("other", "modern", "sports"),
    expected: [],
  },
];

let failed = 0;
for (const { label, tags, expected } of cases) {
  const actual = rankPresetIds(presetIds, tags).map(nameOf);
  console.log(`${label}: ${actual.join(", ") || "(none)"}`);
  try {
    assert.deepEqual(actual, expected);
  } catch {
    failed += 1;
    console.error(`  expected: ${expected.join(", ") || "(none)"}`);
  }
}

const emblemCases: { label: string; make: unknown; origin: string; flag: string | null; badge: string | null }[] = [
  { label: "NSX", make: "honda", origin: "jdm", flag: "Japan", badge: "Honda" },
  { label: "E30 BMW", make: "BMW", origin: "euro", flag: "Germany", badge: "BMW" },
  { label: "AMG", make: "Mercedes-Benz", origin: "euro", flag: "Germany", badge: "Mercedes" },
  { label: "Alfa Romeo", make: "Alfa Romeo", origin: "euro", flag: "Italy", badge: null },
  { label: "Citroën", make: "Citroën", origin: "euro", flag: "France", badge: null },
  { label: "Dodge", make: "dodge", origin: "us", flag: "USA", badge: "Dodge" },
  { label: "Unknown make, JDM", make: "unknown", origin: "jdm", flag: "Japan", badge: null },
  { label: "Old tag without make, Euro", make: undefined, origin: "euro", flag: null, badge: null },
  { label: "Unsafe make", make: "constructor", origin: "other", flag: null, badge: null },
];
for (const { label, make, origin, flag, badge } of emblemCases) {
  const suggested = suggestedEmblems(parseCarTags({ make, origin, era: "modern" }));
  const actual = {
    flag: FLAG_PRESETS.find((p) => p.id === `flag-${suggested.flag}`)?.name ?? null,
    badge: badgePresets("Black").find((p) => p.id === `badge-${suggested.badge}`)?.name ?? null,
  };
  console.log(`${label}: ${actual.flag ?? "no flag"}, ${actual.badge ?? "no badge"}`);
  try {
    assert.deepEqual(actual, { flag, badge });
  } catch {
    failed += 1;
    console.error(`  expected: ${flag ?? "no flag"}, ${badge ?? "no badge"}`);
  }
}
if (failed) {
  console.error(`${failed} case(s) failed`);
  process.exit(1);
}
console.log(`All ${cases.length + emblemCases.length} cases match.`);
