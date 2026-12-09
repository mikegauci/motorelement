import Link from "next/link";
import { getContent } from "@/lib/content/queries";
import { announcementVersion, isAnnouncementLive } from "@/lib/content/announcement";
import type { AnnouncementTone } from "@/lib/content/schemas";
import { AnnouncementDismiss } from "./AnnouncementDismiss";

const BAR_ID = "announcement-bar";
const STORAGE_KEY = "me_announcement_dismissed";

const TONE_CLASSES: Record<AnnouncementTone, string> = {
  ignition: "bg-ignition text-white",
  obsidian: "border-b border-border bg-obsidian text-white",
  white: "bg-white text-void",
};

const hideScript = `(function(){var b=document.getElementById("${BAR_ID}");if(!b)return;var n=Date.now(),s=b.dataset.start,e=b.dataset.end;var d=false;try{d=b.dataset.dismissible==="1"&&localStorage.getItem("${STORAGE_KEY}")===b.dataset.version}catch(x){}if(d||(s&&n<Date.parse(s))||(e&&n>=Date.parse(e)))b.hidden=true})()`;

export async function AnnouncementBar() {
  const announcement = await getContent("announcement");
  if (!isAnnouncementLive(announcement, new Date())) return null;

  const version = announcementVersion(announcement);
  const external = /^https:\/\//.test(announcement.link);
  const linkClass = "underline decoration-current/50 underline-offset-4 hover:decoration-current";

  return (
    <>
      <div
        id={BAR_ID}
        data-version={version}
        data-start={announcement.startsAt || undefined}
        data-end={announcement.endsAt || undefined}
        data-dismissible={announcement.dismissible ? "1" : undefined}
        className={`relative ${TONE_CLASSES[announcement.tone]}`}
        suppressHydrationWarning
      >
        <p className="mx-auto max-w-7xl px-10 py-2 text-center font-sub text-xs font-bold uppercase tracking-widest sm:text-sm">
          {announcement.link ? (
            external || announcement.link.startsWith("mailto:") ? (
              <a href={announcement.link} className={linkClass} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
                {announcement.text}
              </a>
            ) : (
              <Link href={announcement.link} className={linkClass}>
                {announcement.text}
              </Link>
            )
          ) : (
            announcement.text
          )}
        </p>
        {announcement.dismissible && (
          <AnnouncementDismiss barId={BAR_ID} storageKey={STORAGE_KEY} version={version} />
        )}
      </div>
      <script dangerouslySetInnerHTML={{ __html: hideScript }} />
    </>
  );
}
