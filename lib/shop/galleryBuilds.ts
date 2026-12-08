import { getPublicCornerBuilds } from "@/lib/supabase/queries/customersCorner";

export interface GalleryBuild {
  id: string;
  label: string;
  before: string;
  after: string;
  credit?: string;
}

const GALLERY_SIZE = 6;

export const STATIC_GALLERY_BUILDS: GalleryBuild[] = [
  {
    id: "supra",
    label: "SUPRA",
    before: "/images/gallery/builds/supra-before-1.jpg",
    after: "/images/gallery/builds/supra-after.jpg",
  },
  {
    id: "mustang",
    label: "MUSTANG",
    before: "/images/gallery/builds/mustang-before-1.jpg",
    after: "/images/gallery/builds/mustang-after-1.jpg",
  },
  {
    id: "nsx",
    label: "NSX",
    before: "/images/gallery/builds/nsx-before.jpg",
    after: "/images/gallery/builds/nsx-after.jpg",
  },
  {
    id: "landcruiser",
    label: "LAND CRUISER",
    before: "/images/gallery/builds/landcruise-before.jpg",
    after: "/images/gallery/builds/landcruiser-after.jpg",
  },
  {
    id: "mr2",
    label: "MR2",
    before: "/images/gallery/builds/mr2-before.jpeg",
    after: "/images/gallery/builds/mr2-after-1.jpg",
  },
  {
    id: "sw20",
    label: "SW20",
    before: "/images/gallery/builds/sw20-before-2.jpg",
    after: "/images/gallery/builds/sw20-after-2.jpg",
  },
];

export async function getGalleryBuilds(): Promise<GalleryBuild[]> {
  const featured = await getPublicCornerBuilds({ featuredOnly: true, limit: 12 });
  const real: GalleryBuild[] = featured.map((build) => ({
    id: build.id,
    label: build.carLabel,
    before: build.photoUrl,
    after: build.mockupUrl,
    credit: build.firstName,
  }));
  const padding = STATIC_GALLERY_BUILDS.slice(0, Math.max(0, GALLERY_SIZE - real.length));
  return [...real, ...padding];
}
