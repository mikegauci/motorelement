import { cornerPromoted } from "@/lib/customersCorner/settings";
import { StorefrontOnly } from "@/components/shared/StorefrontOnly";
import type { Metadata } from "next";
import { Barlow_Condensed, Inter, Space_Mono } from "next/font/google";
import { Header } from "@/components/shared/Header";
import { AnnouncementBar } from "@/components/shared/AnnouncementBar";
import { SavedCodeBanner } from "@/components/shared/SavedCodeBanner";
import { Footer } from "@/components/shared/Footer";
import { CartDrawer } from "@/components/shared/CartDrawer";
import { CookieConsent } from "@/components/shared/CookieConsent";
import { ConversionWidgets } from "@/components/shared/ConversionWidgets";
import { Observability } from "@/components/shared/Observability";
import { GoogleAnalytics } from "@/components/shared/GoogleAnalytics";
import { CartProvider } from "@/components/providers/CartProvider";
import { OfferSettingsProvider } from "@/components/providers/OfferSettingsProvider";
import { getOfferSettings } from "@/lib/offers/settingsServer";
import { cartOfferSettings } from "@/lib/offers/settings";
import { promotedCars } from "@/lib/cars/promoted";
import { giftCardsPromoted } from "@/lib/giftCards/sales";
import { siteUrl } from "@/lib/email/layout";
import { DEFAULT_SHARE_IMAGE } from "@/lib/seo/metadata";
import { SITE_NAME } from "@/lib/seo/structuredData";
import "./globals.css";

const barlowCondensed = Barlow_Condensed({
  weight: ["400", "700", "900"],
  subsets: ["latin"],
  variable: "--font-heading",
  display: "swap",
});

const barlowCondensedSub = Barlow_Condensed({
  weight: ["400", "700"],
  subsets: ["latin"],
  variable: "--font-sub",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-body",
  display: "swap",
});

const spaceMono = Space_Mono({
  weight: ["400", "700"],
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

const DEFAULT_TITLE = "Motor Element | Custom Car Apparel & Gifts";
const DEFAULT_DESCRIPTION =
  "Your car. Your art. Your style. Custom car T-shirts, hoodies, mugs and wall art made from a photo of your own car.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: DEFAULT_TITLE,
  description: DEFAULT_DESCRIPTION,
  applicationName: SITE_NAME,
  verification: {
    other: {
      "business-profile-verification": "z1l_EoTzT_tCUqWaBFag2ffIIoWeqR6ZlD0YVsc0J80",
    },
  },
  openGraph: {
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    siteName: SITE_NAME,
    type: "website",
    locale: "en_US",
    images: [DEFAULT_SHARE_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    images: [DEFAULT_SHARE_IMAGE.url],
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${barlowCondensed.variable} ${barlowCondensedSub.variable} ${inter.variable} ${spaceMono.variable}`}
    >
      <body className="bg-void text-white font-body antialiased">
        <OfferSettingsProvider value={cartOfferSettings(await getOfferSettings())}>
        <CartProvider>
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-black"
          >
            Skip to content
          </a>
          <StorefrontOnly>
            <AnnouncementBar />
            <SavedCodeBanner />
            <Header giftCards={await giftCardsPromoted()} cars={(await promotedCars()).length > 0} corner={await cornerPromoted()} />
          </StorefrontOnly>
          <main id="main-content">{children}</main>
          <StorefrontOnly>
            <Footer />
            <CartDrawer />
            <CookieConsent />
            <ConversionWidgets />
          </StorefrontOnly>
          <Observability />
          <GoogleAnalytics />
        </CartProvider>
        </OfferSettingsProvider>
      </body>
    </html>
  );
}
