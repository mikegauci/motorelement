"use client";

import { openProductHelp, type HelpTopic } from "@/lib/shop/productHelp";

export default function ProductHelpLink({
  topic,
  className = "",
  children,
}: {
  topic?: HelpTopic;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={() => openProductHelp(topic)}
      className={`text-left text-white underline decoration-ignition underline-offset-4 transition-colors hover:text-ignition ${className}`}
    >
      {children}
    </button>
  );
}
