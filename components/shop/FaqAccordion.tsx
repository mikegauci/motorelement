import { ChevronDown } from "lucide-react";
import type { FaqItem } from "@/lib/shop/faq";

export function FaqAccordion({
  items,
  name,
  openFirst = false,
}: {
  items: FaqItem[];
  name: string;
  openFirst?: boolean;
}) {
  return (
    <div className="border-t border-border">
      {items.map((faq, index) => (
        <details
          key={faq.question}
          name={name}
          className="group border-b border-border"
          {...(openFirst && index === 0 ? ({ defaultOpen: true } as React.HTMLAttributes<HTMLDetailsElement>) : {})}
        >
          <summary className="flex w-full cursor-pointer list-none items-center justify-between gap-4 py-6 text-left [&::-webkit-details-marker]:hidden">
            <span className="font-sub text-base font-bold uppercase tracking-widest text-white">
              {faq.question}
            </span>
            <ChevronDown
              size={20}
              className="shrink-0 text-muted transition-transform duration-300 group-open:rotate-180 group-open:text-ignition"
              aria-hidden
            />
          </summary>
          <p className="pb-6 text-sm leading-relaxed text-muted">{faq.answer}</p>
        </details>
      ))}
    </div>
  );
}
