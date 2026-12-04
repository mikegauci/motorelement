import Link from "next/link";
import { Upload, Sparkles, Shirt } from "lucide-react";
import { PRIMARY_BUILD_HREF } from "@/components/shop/homeCta";

const STEP_ICONS: Record<string, React.ReactNode> = {
  "01": <Upload strokeWidth={1.5} className="h-7 w-7 md:h-12 md:w-12" />,
  "02": <Sparkles strokeWidth={1.5} className="h-7 w-7 md:h-12 md:w-12" />,
  "03": <Shirt strokeWidth={1.5} className="h-7 w-7 md:h-12 md:w-12" />,
};

interface StepCardProps {
  number: string;
  title: string;
  description: string;
  highlighted?: boolean;
  ctaHref?: string;
}

export function StepCard({
  number,
  title,
  description,
  ctaHref = PRIMARY_BUILD_HREF,
}: StepCardProps) {
  return (
    <Link href={ctaHref} className="block">
      <div className="group relative flex flex-col gap-4 overflow-hidden rounded-2xl border border-border bg-obsidian p-5 md:p-10 md:min-h-[420px] transition-colors duration-300 hover:bg-ignition hover:border-ignition cursor-pointer">
        <span className="absolute top-0 right-5 font-heading md:text-[190px] text-[64px] leading-none text-white/[0.06] group-hover:text-white/20 transition-colors duration-300">
          {number}
        </span>

        <div className="relative z-10 flex flex-1 flex-row items-start gap-4 md:flex-col md:gap-6">
          <div className="flex h-12 w-12 shrink-0 md:h-16 md:w-16 items-center justify-center rounded-lg bg-carbon text-muted border border-border transition-colors duration-300 group-hover:bg-white/20 group-hover:text-white group-hover:border-white/20">
            {STEP_ICONS[number]}
          </div>

          <div className="flex min-w-0 flex-col gap-1 md:gap-6">
            <h3 className="font-heading md:mt-20 md:text-6xl text-3xl leading-none text-white">
              {title}
            </h3>

            <p className="text-sm md:text-base leading-relaxed text-muted transition-colors duration-300 group-hover:text-white/80">
              {description}
            </p>
          </div>
        </div>
      </div>
    </Link>
  );
}
