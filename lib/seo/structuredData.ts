import { siteUrl } from "@/lib/email/layout";
import { SHIPPING_COUNTRIES, SOCIAL_LINKS, SUPPORT_EMAIL } from "@/lib/shop/siteInfo";
import {
  EXPRESS_SHIPPING_COUNTRY,
  isExpressEligible,
  shippingCents,
  type ShippingCountry,
} from "@/lib/shop/shipping";
import { wallArtBlockedCountries } from "@/lib/shop/wallArt";
import type { ProductType } from "@/types/product";

export const SITE_NAME = "Motor Element";
const SITE_LOGO_PATH = "/logo-square.png";
const SITE_LOGO_SIZE = 180;
const FOUNDING_YEAR = "2018";

export const STANDARD_HANDLING_DAYS = { min: 2, max: 5 };
export const STANDARD_TRANSIT_DAYS = { min: 5, max: 10 };
const EXPRESS_HANDLING_DAYS = { min: 1, max: 2 };
export const EXPRESS_TRANSIT_DAYS = { min: 2, max: 4 };

type JsonLd = Record<string, unknown>;

export function organizationId() {
  return `${siteUrl()}/#organization`;
}

function returnPolicyId() {
  return `${siteUrl()}/returns#policy`;
}

function shippingId(method: "standard" | "express", type: ProductType, cents: number) {
  const special = cents === shippingCents(method) ? "" : `-${cents}`;
  return `${siteUrl()}/shipping#${method}-${type}${special}`;
}

export function shippingCountriesFor(type: ProductType, method: "standard" | "express" = "standard"): ShippingCountry[] {
  if (method === "express") return [EXPRESS_SHIPPING_COUNTRY];
  const blocked = new Set(wallArtBlockedCountries([type]));
  return SHIPPING_COUNTRIES.map(({ code }) => code).filter((code) => !blocked.has(code));
}

function socialProfiles(): string[] {
  return [SOCIAL_LINKS.instagram, SOCIAL_LINKS.facebook, SOCIAL_LINKS.tiktok, SOCIAL_LINKS.etsy];
}

function returnPolicyJsonLd(): JsonLd {
  return {
    "@type": "MerchantReturnPolicy",
    "@id": returnPolicyId(),
    applicableCountry: SHIPPING_COUNTRIES.map(({ code }) => code),
    returnPolicyCategory: "https://schema.org/MerchantReturnNotPermitted",
    merchantReturnLink: `${siteUrl()}/returns`,
  };
}

function businessDays({ min, max }: { min: number; max: number }): JsonLd {
  return { "@type": "QuantitativeValue", minValue: min, maxValue: max, unitCode: "DAY" };
}

function shippingRate(cents: number): JsonLd {
  return { "@type": "MonetaryAmount", value: (cents / 100).toFixed(2), currency: "USD" };
}

function shippingRatesFor(type: ProductType) {
  return shippingMethodsFor(type).flatMap((method) => {
    const countries = shippingCountriesFor(type, method);
    const rates = Array.from(new Set(countries.map((country) => shippingCents(method, country))));
    return rates.map((cents) => ({
      method,
      cents,
      countries: countries.filter((country) => shippingCents(method, country) === cents),
    }));
  });
}

function shippingDetailsJsonLd(
  { method, cents, countries }: ReturnType<typeof shippingRatesFor>[number],
  type: ProductType
): JsonLd {
  const express = method === "express";
  return {
    "@type": "OfferShippingDetails",
    "@id": shippingId(method, type, cents),
    shippingLabel: express ? "Express shipping" : "Standard shipping",
    shippingRate: shippingRate(cents),
    shippingDestination: countries.map((code) => ({ "@type": "DefinedRegion", addressCountry: code })),
    deliveryTime: {
      "@type": "ShippingDeliveryTime",
      handlingTime: businessDays(express ? EXPRESS_HANDLING_DAYS : STANDARD_HANDLING_DAYS),
      transitTime: businessDays(express ? EXPRESS_TRANSIT_DAYS : STANDARD_TRANSIT_DAYS),
    },
  };
}

export function shippingMethodsFor(type: ProductType): ("standard" | "express")[] {
  return isExpressEligible([type]) ? ["standard", "express"] : ["standard"];
}

export function offerPolicyRefs(type: ProductType): JsonLd {
  return {
    shippingDetails: shippingRatesFor(type).map(({ method, cents }) => ({ "@id": shippingId(method, type, cents) })),
    hasMerchantReturnPolicy: { "@id": returnPolicyId() },
  };
}

export function offerPolicyNodes(type: ProductType): JsonLd[] {
  return [...shippingRatesFor(type).map((rate) => shippingDetailsJsonLd(rate, type)), returnPolicyJsonLd()];
}

export function organizationJsonLd(): JsonLd {
  const url = siteUrl();
  return {
    "@type": "OnlineStore",
    "@id": organizationId(),
    name: SITE_NAME,
    url,
    logo: {
      "@type": "ImageObject",
      url: `${url}${SITE_LOGO_PATH}`,
      width: SITE_LOGO_SIZE,
      height: SITE_LOGO_SIZE,
    },
    image: `${url}/images/hero-img2.jpg`,
    description:
      "Custom car T-shirts, hoodies, mugs, posters and canvas prints, illustrated from a photo of your own car.",
    email: SUPPORT_EMAIL,
    foundingDate: FOUNDING_YEAR,
    sameAs: socialProfiles(),
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer support",
      email: SUPPORT_EMAIL,
      url: `${url}/contact`,
      availableLanguage: "English",
    },
    hasMerchantReturnPolicy: returnPolicyJsonLd(),
  };
}

export function websiteJsonLd(): JsonLd {
  const url = siteUrl();
  return {
    "@type": "WebSite",
    "@id": `${url}/#website`,
    name: SITE_NAME,
    url: `${url}/`,
    inLanguage: "en",
    publisher: { "@id": organizationId() },
  };
}

export function breadcrumbJsonLd(items: { name: string; path: string }[]): JsonLd {
  const url = siteUrl();
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: `${url}${item.path}`,
    })),
  };
}

export function collectionPageJsonLd({
  name,
  description,
  path,
  image,
  items,
}: {
  name: string;
  description: string;
  path: string;
  image?: string;
  items: { name: string; path: string }[];
}): JsonLd {
  const url = siteUrl();
  return {
    "@type": "CollectionPage",
    "@id": `${url}${path}#webpage`,
    url: `${url}${path}`,
    name,
    description,
    ...(image ? { primaryImageOfPage: { "@type": "ImageObject", url: image } } : {}),
    isPartOf: { "@id": `${url}/#website` },
    publisher: { "@id": organizationId() },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: items.length,
      itemListElement: items.map((item, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: item.name,
        url: `${url}${item.path}`,
      })),
    },
  };
}

export function serializeJsonLd(data: JsonLd): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
