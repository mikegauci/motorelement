import {
  Award,
  Globe,
  Heart,
  Package,
  PenTool,
  ShieldCheck,
  Shirt,
  Sparkles,
  Star,
  Truck,
  Upload,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { ContentIconName } from "@/lib/content/schemas";

const ICONS: Record<ContentIconName, LucideIcon> = {
  upload: Upload,
  sparkles: Sparkles,
  shirt: Shirt,
  award: Award,
  truck: Truck,
  "shield-check": ShieldCheck,
  zap: Zap,
  globe: Globe,
  "pen-tool": PenTool,
  star: Star,
  heart: Heart,
  package: Package,
};

export function ContentIcon({
  name,
  size,
  className,
}: {
  name: ContentIconName;
  size?: number;
  className?: string;
}) {
  const Icon = ICONS[name];
  return <Icon size={size} strokeWidth={1.5} className={className} aria-hidden />;
}
