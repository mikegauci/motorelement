import { Fragment, type ReactNode } from "react";
import Link from "next/link";
import { ToConfirm } from "@/components/shop/legal/LegalPage";
import { CookieSettingsButton } from "@/components/shared/CookieConsent";
import { SHIPPING_COUNTRIES } from "@/lib/shop/siteInfo";
import { blockToken, resolveTokens, type BlockToken } from "@/lib/content/tokens";

const INLINE_PATTERN = /\*\*(.+?)\*\*|\[TO CONFIRM:\s*([^\]]+)\]|\[([^\]]+)\]\(([^)\s]+)\)/;

function safeHref(href: string) {
  if (/^\/(?!\/)/.test(href) || /^#/.test(href)) return href;
  if (/^https:\/\//.test(href) || /^mailto:/.test(href)) return href;
  return null;
}

function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  const pattern = new RegExp(INLINE_PATTERN.source, "g");
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    const index = match.index;
    if (index > lastIndex) nodes.push(text.slice(lastIndex, index));
    const [whole, bold, toConfirm, label, rawHref] = match;
    if (bold !== undefined) {
      nodes.push(<strong key={index}>{renderInline(bold)}</strong>);
    } else if (toConfirm !== undefined) {
      nodes.push(<ToConfirm key={index}>{toConfirm.trim()}</ToConfirm>);
    } else {
      const href = safeHref(rawHref);
      if (!href) {
        nodes.push(whole);
      } else if (href.startsWith("/")) {
        nodes.push(
          <Link key={index} href={href}>
            {label}
          </Link>
        );
      } else {
        nodes.push(
          <a key={index} href={href} {...(href.startsWith("https://") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
            {label}
          </a>
        );
      }
    }
    lastIndex = index + whole.length;
  }
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}

function BlockTokenView({ token }: { token: BlockToken }) {
  if (token === "cookie_settings_button") {
    return (
      <p>
        <CookieSettingsButton />
      </p>
    );
  }
  return (
    <ul className="!list-none !space-y-0 !pl-0 grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3">
      {SHIPPING_COUNTRIES.map((country) => (
        <li key={country.code} className="!pl-0">
          {country.name}
        </li>
      ))}
    </ul>
  );
}

export function Markdown({ source }: { source: string }) {
  const blocks = resolveTokens(source.replace(/\r\n/g, "\n"))
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean);

  return (
    <>
      {blocks.map((block, index) => {
        const token = blockToken(block);
        if (token) return <BlockTokenView key={index} token={token} />;

        const lines = block.split("\n").map((line) => line.trim());
        if (lines.every((line) => /^[-*]\s+/.test(line))) {
          return (
            <ul key={index}>
              {lines.map((line, lineIndex) => (
                <li key={lineIndex}>{renderInline(line.replace(/^[-*]\s+/, ""))}</li>
              ))}
            </ul>
          );
        }

        return (
          <p key={index}>
            {lines.map((line, lineIndex) => (
              <Fragment key={lineIndex}>
                {lineIndex > 0 && " "}
                {renderInline(line)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </>
  );
}
