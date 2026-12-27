import type { Metadata } from "next";
import Image from "next/image";
import { after } from "next/server";
import { notFound } from "next/navigation";
import { MakeYoursLink, SharedDesignOwner } from "@/components/shop/share/SharedDesignActions";
import { primaryCtaClass } from "@/components/shop/homeCta";
import { Container } from "@/components/ui/Container";
import { carProducts, formatPrice } from "@/lib/cars/page";
import { REFERRAL_PERCENT_OFF } from "@/lib/referrals/terms";
import { pageMetadata } from "@/lib/seo/metadata";
import { findSharedDesign, markSharedDesignOpened } from "@/lib/sharedDesigns/designs";
import { friendOfferPath } from "@/lib/sharedDesigns/friendOffer";
import { SHARE_BACKGROUNDS, sharedDesignPath, sharedPicturePath, sharedPreviewPath } from "@/lib/sharedDesigns/path";
import type { ProductType } from "@/types/product";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }> };

const TITLE = "This started as a photo of a car";

const PRODUCTS: { type: ProductType; label: string; image: string }[] = [
  { type: "hoodie", label: "Hoodie", image: "hoodie" },
  { type: "t-shirt", label: "T-shirt", image: "tee" },
  { type: "mug", label: "Mug", image: "mug" },
  { type: "poster", label: "Poster", image: "poster-white" },
  { type: "canvas", label: "Canvas", image: "canvas-black" },
];

async function currentDesign({ params }: Props) {
  const design = await findSharedDesign((await params).token);
  if (!design) notFound();
  return design;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { token } = await currentDesign(props);
  return {
    ...pageMetadata({
      path: sharedDesignPath(token),
      title: TITLE,
      description: "Make artwork from your own car.",
      image: { url: sharedPreviewPath(token), width: 1200, height: 630, alt: "Car artwork made at Motor Element" },
    }),
    robots: { index: false, follow: false },
    referrer: "origin",
  };
}

export default async function SharedDesignPage(props: Props) {
  const [design, products] = await Promise.all([currentDesign(props), carProducts()]);
  after(() => markSharedDesignOpened(design.id));
  const offer = await friendOfferPath(design);
  const { token, theme } = design;
  const same = products.find(({ id }) => id === design.productId);
  const listed = PRODUCTS.flatMap((item) => {
    const product = products.find(({ type }) => type === item.type);
    return product ? [{ ...item, product }] : [];
  });

  return (
    <div className="bg-void py-6 md:py-10">
      <Container>
        <div className="grid items-center gap-7 md:grid-cols-[1.25fr_1fr] md:gap-16">
          <div style={{ backgroundColor: SHARE_BACKGROUNDS[theme].color }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={sharedPicturePath(token)}
              alt="Car artwork made at Motor Element"
              width={1080}
              height={1350}
              className="mx-auto h-auto w-full md:max-h-[600px] md:w-auto"
            />
          </div>
          <div>
            <h1 className="text-balance font-heading text-[46px] uppercase leading-none text-white md:text-[56px] lg:text-[68px]">
              {TITLE}
            </h1>
            <p className="mt-4 max-w-[480px] text-base text-neutral-300 md:text-lg">
              Send us a photo of yours and we&apos;ll draw it, with your wheels, your color and your plate.
            </p>
            {offer && (
              <div className="mt-6 max-w-[480px] border border-l-4 border-border border-l-ignition bg-obsidian px-5 py-4">
                <h2 className="font-heading text-[28px] uppercase leading-none text-white">
                  {REFERRAL_PERCENT_OFF}% off your first order
                </h2>
                <p className="mt-2 text-sm text-neutral-300">From the friend who shared this. We&apos;ll email you the code.</p>
              </div>
            )}
            <MakeYoursLink
              token={token}
              href={offer ?? (same ? `/product/${same.slug}` : "/products")}
              className={`${primaryCtaClass} ${offer ? "mt-4" : "mt-6"} w-full md:w-auto md:px-10`}
            >
              {offer ? `Get ${REFERRAL_PERCENT_OFF}% off and make yours` : "Make yours"}
            </MakeYoursLink>
            {products.length > 0 && (
              <p className="mt-3 text-sm text-neutral-400">
                From {formatPrice(Math.min(...products.map(({ basePrice }) => basePrice)))}, before shipping
              </p>
            )}
          </div>
        </div>

        {listed.length > 0 && (
          <section className="mt-14 border-t border-border pt-9">
            <h2 className="text-balance font-heading text-[38px] uppercase leading-none text-white">
              Then put it on something
            </h2>
            <div className="mt-6 grid grid-cols-2 gap-x-3 gap-y-6 md:grid-cols-5 md:gap-4">
              {listed.map(({ product, label, image }, index) => {
                const wide = index === 0 && listed.length % 2 === 1;
                return (
                  <MakeYoursLink
                    key={product.id}
                    token={token}
                    href={`/product/${product.slug}`}
                    className={`group block min-w-0 ${wide ? "col-span-2 md:col-span-1" : ""}`}
                  >
                    <div className={`relative overflow-hidden bg-carbon ${wide ? "aspect-[3/2] md:aspect-square" : "aspect-square"}`}>
                      <Image
                        src={`/images/catalog/${image}.webp`}
                        alt=""
                        fill
                        sizes={`(min-width: 768px) 20vw, ${wide ? "100vw" : "50vw"}`}
                        className="object-cover duration-300 motion-safe:transition-transform motion-safe:group-hover:scale-[1.025]"
                      />
                    </div>
                    <div className="mt-2.5 flex items-baseline justify-between gap-2 font-sub text-xl font-bold uppercase leading-none text-white">
                      <h3>{label}</h3>
                      <span>{formatPrice(product.basePrice)}</span>
                    </div>
                  </MakeYoursLink>
                );
              })}
            </div>
          </section>
        )}

        <div className="mt-11 text-[13px] text-neutral-400">
          <SharedDesignOwner token={token} />
        </div>
      </Container>
    </div>
  );
}
