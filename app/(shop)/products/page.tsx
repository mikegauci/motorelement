import { photoToPrint } from "@/lib/shop/photoToPrint";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo/metadata";
import Image from "next/image";
import { siteUrl } from "@/lib/email/layout";
import { serializeJsonLd } from "@/lib/seo/structuredData";
import { getActiveProducts } from "@/lib/supabase/queries/products";
import { getDropProductIds, getStorefrontDrops } from "@/lib/supabase/queries/drops";
import LimitedDropsGrid from "@/components/shop/drops/LimitedDropsGrid";
import { ProductCatalog } from "@/components/shop/product/ProductCatalog";
import { giftCardsPromoted } from "@/lib/giftCards/sales";
import { FaqAccordion } from "@/components/shop/FaqAccordion";

export const metadata: Metadata = pageMetadata({
  title: "Custom Car Apparel, Gifts & Wall Art | Motor Element",
  description:
    "Create custom car T-shirts, hoodies, mugs, posters and canvas prints from your own car photo. Design a personalised gift for a car enthusiast.",
  path: "/products",
});

const questions = [
  {
    question: "Can I put my own car on a T-shirt?",
    answer: "Yes. Choose the Custom Car T-Shirt, upload a photo of your car and pick a design style. Try a front or back print to see where your artwork looks best.",
  },
  {
    question: "Does it have to be a JDM car?",
    answer: "Your photo is the starting point, so you can use a European hatchback, an American muscle car, a classic off-roader or your daily driver.",
  },
  {
    question: "Which photo should I use?",
    answer: "Pick a sharp, well-lit photo with the whole car in frame. A three-quarter view shows the front and side together, including details like your wheels and stance.",
  },
  {
    question: "Can I preview my design before ordering?",
    answer: "Yes. Use the product preview to check how the artwork sits on your chosen item. Look closely at the details of your car before adding it to your cart.",
  },
  {
    question: "What makes a good gift for a car enthusiast?",
    answer: "Start with a photo of a car that means something to them, like their first car or a project they just finished. A mug or wall print works well if you’re unsure of their clothing size.",
  },
];

export default async function ProductsPage() {
  const [{ data: allProducts }, { data: drops }, { data: dropIds }, giftCards] = await Promise.all([
    getActiveProducts(),
    getStorefrontDrops(),
    getDropProductIds(),
    giftCardsPromoted(),
  ]);
  const products = allProducts?.filter((product) => !dropIds?.has(product.id)) ?? [];
  const list = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: products.map(({ slug, name }, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name,
      url: `${siteUrl()}/product/${slug}`,
    })),
  };

  return (
    <div className="mx-auto max-w-7xl px-6 pb-24 pt-10 lg:pt-14">
      <p className="mb-3 font-sub text-sm font-bold uppercase tracking-[0.18em] text-redline">Shop all</p>
      <h1 className="text-balance font-heading text-[2.75rem] font-black leading-none sm:text-5xl lg:text-7xl">
        Custom car apparel &amp; merch
      </h1>
      <p className="mt-5 max-w-3xl text-base leading-relaxed text-neutral-300">
        Turn a photo of your car into custom artwork. Choose a T-shirt, hoodie, ceramic mug,
        satin poster or canvas print, then preview your design before you order.
      </p>
      <LimitedDropsGrid drops={drops ?? []} />
      {products.length ? (
        <>
          <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(list) }} />
          <ProductCatalog products={products} giftCards={giftCards} />
        </>
      ) : (
        <p className="mt-8 text-sm text-muted">No custom products available yet. Check back soon.</p>
      )}

      <section className="mt-16 border-t border-border pt-12 lg:mt-24">
        <h2 className="font-heading text-4xl sm:text-5xl">From photo to product</h2>
        <div className="mt-7 grid gap-6 sm:grid-cols-3">
          {photoToPrint.map(({ title, src, alt }, index) => (
            <div key={title}>
              <h3 className="mb-3 font-sub font-bold uppercase tracking-widest">
                <span className="mr-3 font-mono text-sm text-redline">0{index + 1}</span>{title}
              </h3>
              <div className="relative aspect-[4/3]">
                <Image src={src} alt={alt} fill sizes="(min-width: 1280px) 395px, (min-width: 640px) 33vw, 100vw" className="object-cover" />
              </div>
            </div>
          ))}
        </div>
      </section>
      <section className="mt-16 grid gap-8 lg:mt-24 lg:grid-cols-3">
        <h2 className="font-heading text-4xl sm:text-5xl">Frequently asked questions</h2>
        <div className="lg:col-span-2">
          <FaqAccordion items={questions} name="products-faq" />
        </div>
      </section>
    </div>
  );
}
