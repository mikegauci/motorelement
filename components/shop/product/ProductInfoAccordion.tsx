import { ChevronDown } from "lucide-react";
import type { ProductType } from "@/types/product";
import {
  PRODUCTION_DAYS,
  SHIPPING_DAYS,
  productCopy,
} from "@/lib/shop/productContent";
import ProductInfoPhoto from "./ProductInfoPhoto";
import ProductDimensions from "./ProductDimensions";
import ProductHelpLink from "./ProductHelpLink";

const CM_PER_INCH = 2.54;

function Item({
  id,
  title,
  defaultOpen,
  children,
}: {
  id: string;
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details id={id} open={defaultOpen} className="group scroll-mt-24 border-b border-border">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 font-sub text-sm font-bold uppercase tracking-widest text-white [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown size={18} className="shrink-0 text-muted transition-transform group-open:rotate-180" />
      </summary>
      <div className="pb-6 font-body text-sm leading-relaxed text-muted">{children}</div>
    </details>
  );
}

function Bullets({ items }: { items: React.ReactNode[] }) {
  return (
    <ul className="list-disc space-y-1.5 pl-5 marker:text-ignition">
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  );
}

export default function ProductInfoAccordion({ type }: { type: ProductType }) {
  const copy = productCopy(type);
  const guide = copy.sizeGuide;

  return (
    <section aria-label="Product information" className="mx-auto max-w-7xl px-6 pb-12 pt-6 md:pb-16">
      <div className="border-t border-border lg:ml-auto lg:w-[calc(50%-1.5rem)]">
        <Item id="product-details" title="Details" defaultOpen>
          <div className="grid grid-cols-2 gap-2">
            <ProductInfoPhoto type={type} shot="details" />
            <ProductInfoPhoto type={type} shot="material" />
          </div>
          <Bullets items={copy.details} />
        </Item>
        <Item id="size-guide" title="Sizing & size guide">
          <ProductInfoPhoto type={type} shot="sizing" />
          <ProductDimensions type={type} sizes={guide?.rows} />
          <p>
            {copy.sizingNote}{" "}
            <ProductHelpLink topic="sizing">Ask us about sizing</ProductHelpLink>
          </p>
          {guide && (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border font-sub uppercase tracking-widest text-white">
                    <th scope="col" className="py-2 pr-4">Size</th>
                    {guide.columns.map((col) => (
                      <th key={col} scope="col" className="py-2 pr-4">{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {guide.rows.map((row) => (
                    <tr key={row.size} className="border-b border-border/60">
                      <th scope="row" className="py-2 pr-4 font-sub font-bold text-white">{row.size}</th>
                      {row.values.map((value, i) => (
                        <td key={guide.columns[i]} className="py-2 pr-2 tabular-nums text-white">
                          {value} in <span className="inline-block text-muted">/ {Math.round(value * CM_PER_INCH)} cm</span>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-3 text-xs">{guide.note}</p>
            </div>
          )}
        </Item>
        <Item id="product-care" title="Care">
          <ProductInfoPhoto type={type} shot="care" />
          <Bullets items={copy.care} />
        </Item>
        <Item id="shipping-returns" title="Shipping & returns">
          <ProductInfoPhoto type={type} shot="shipping" />
          <Bullets
            items={[
              `Every order is printed for you, which takes ${PRODUCTION_DAYS}.`,
              `Shipping then takes ${SHIPPING_DAYS} depending on where you are. You'll get a tracking link by email.`,
              <>
                If there&apos;s a print defect, shipping damage, or the product doesn&apos;t match what you designed,{" "}
                <ProductHelpLink topic="delivery">contact us</ProductHelpLink> and we&apos;ll arrange a free
                reprint or a full refund.
              </>,
            ]}
          />
        </Item>
      </div>
    </section>
  );
}
