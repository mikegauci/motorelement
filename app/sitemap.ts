import { published } from "@/lib/blog/queries";
import { CARS_PATH, carPath } from "@/lib/cars/model";
import { publishedCars } from "@/lib/cars/queries";
import { CORNER_PATH, brandPath, listingPath } from "@/lib/customersCorner/path";
import { sitemapListings } from "@/lib/customersCorner/listings";
import { cornerPromoted } from "@/lib/customersCorner/settings";
import { modified } from "@/lib/blog/model";
import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/email/layout";
import { creatorsPromoted } from "@/lib/creators/settings";
import { CREATORS_PATH } from "@/lib/creators/terms";
import { GIFT_CARDS_PATH } from "@/lib/giftCards/options";
import { giftCardsPromoted } from "@/lib/giftCards/sales";
import { GIFTS_PATH } from "@/lib/shop/giftIdeas";
import { storefrontSlug } from "@/lib/shop/productSlugs";
import { createPublicClient } from "@/lib/supabase/public";

export const dynamic = "force-dynamic";

type ChangeFrequency = MetadataRoute.Sitemap[number]["changeFrequency"];

interface StaticPage {
  path: string;
  contentKey?: string;
  changeFrequency: ChangeFrequency;
  priority: number;
}

const GIFT_CARDS_PAGE: StaticPage = { path: GIFT_CARDS_PATH, changeFrequency: "monthly", priority: 0.7 };

const CREATORS_PAGE: StaticPage = { path: CREATORS_PATH, changeFrequency: "monthly", priority: 0.4 };

const STATIC_PAGES: StaticPage[] = [
  { path: "/", changeFrequency: "weekly", priority: 1 },
  { path: "/products", changeFrequency: "weekly", priority: 0.9 },
  { path: GIFTS_PATH, changeFrequency: "weekly", priority: 0.8 },
  { path: "/customers-corner", changeFrequency: "weekly", priority: 0.6 },
  { path: "/about", contentKey: "about", changeFrequency: "monthly", priority: 0.6 },
  { path: "/faq", changeFrequency: "monthly", priority: 0.6 },
  { path: "/contact", changeFrequency: "yearly", priority: 0.4 },
  { path: "/shipping", contentKey: "policy_shipping", changeFrequency: "monthly", priority: 0.5 },
  { path: "/returns", contentKey: "policy_returns", changeFrequency: "monthly", priority: 0.5 },
  { path: "/privacy", contentKey: "policy_privacy", changeFrequency: "yearly", priority: 0.3 },
  { path: "/terms", contentKey: "policy_terms", changeFrequency: "yearly", priority: 0.3 },
];

function latest(dates: (string | null | undefined)[]): Date | undefined {
  const times = dates.map((date) => (date ? Date.parse(date) : NaN)).filter(Number.isFinite);
  return times.length ? new Date(Math.max(...times)) : undefined;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const supabase = createPublicClient();
  const [posts, cars, giftCards, creators, products, content, corner, listings] = await Promise.all([
    published(),
    publishedCars(),
    giftCardsPromoted(),
    creatorsPromoted(),
    supabase.from("products").select("slug, updated_at").eq("active", true).eq("visibility", "public").order("sort_order"),
    supabase.from("site_content").select("key, updated_at"),
    supabase.from("customers_corner_builds").select("reviewed_at").order("reviewed_at", { ascending: false, nullsFirst: false }).limit(1),
    cornerPromoted().then((on) => (on ? sitemapListings() : [])),
  ]);
  if (products.error) throw new Error("Could not load products for the sitemap");

  const contentUpdated = new Map((content.data ?? []).map((row) => [row.key, row.updated_at]));
  const productUpdated = latest((products.data ?? []).map((row) => row.updated_at));
  const homeUpdated = latest([...Array.from(contentUpdated.values()), productUpdated?.toISOString()]);
  const lastModifiedFor: Record<string, Date | undefined> = {
    "/": homeUpdated,
    "/products": productUpdated,
    [CORNER_PATH]: latest([corner.data?.[0]?.reviewed_at, ...listings.map((listing) => listing.updated_at)]),
  };

  const pages = [...STATIC_PAGES, ...(giftCards ? [GIFT_CARDS_PAGE] : []), ...(creators ? [CREATORS_PAGE] : [])].map(({ path, contentKey, changeFrequency, priority }) => {
    const lastModified = contentKey ? latest([contentUpdated.get(contentKey)]) : lastModifiedFor[path];
    return {
      url: `${siteUrl()}${path}`,
      changeFrequency,
      priority,
      ...(lastModified ? { lastModified } : {}),
    };
  });
  const productPages = (products.data ?? []).map(({ slug, updated_at }) => ({
    url: `${siteUrl()}/product/${storefrontSlug(slug)}`,
    lastModified: new Date(updated_at),
    changeFrequency: "weekly" as const,
    priority: 0.9,
  }));
  const articles = posts.map((post) => ({
    url: `${siteUrl()}/blog/${post.slug}`,
    lastModified: modified(post),
  }));
  if (articles.length) {
    articles.push({
      url: siteUrl() + "/blog",
      lastModified: new Date(Math.max(...articles.map((a) => a.lastModified.getTime()))),
    });
  }
  const carsUpdated = latest(cars.map((car) => car.updated_at));
  const carPages = [
    ...(carsUpdated ? [{ url: `${siteUrl()}${CARS_PATH}`, lastModified: carsUpdated, priority: 0.8 }] : []),
    ...cars.map((car) => ({
      url: `${siteUrl()}${carPath(car.slug)}`,
      lastModified: new Date(car.updated_at),
      priority: 0.8,
    })),
  ];
  const brands = Array.from(new Set(listings.map(({ brand }) => brand)));
  const cornerPages = [
    ...brands.map((brand) => ({
      url: `${siteUrl()}${brandPath(brand)}`,
      lastModified: latest(listings.filter((listing) => listing.brand === brand).map((listing) => listing.updated_at)),
      priority: 0.6,
    })),
    ...listings.map((listing) => ({
      url: `${siteUrl()}${listingPath(listing)}`,
      lastModified: new Date(listing.updated_at),
      priority: 0.6,
    })),
  ];
  return [...pages, ...productPages, ...carPages, ...cornerPages, ...articles];
}
