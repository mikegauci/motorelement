import type { ContentData } from "./schemas";

type Announcement = ContentData<"announcement">;

export function isAnnouncementLive(announcement: Announcement, now: Date) {
  if (!announcement.enabled || !announcement.text) return false;
  const time = now.getTime();
  if (announcement.startsAt && time < Date.parse(announcement.startsAt)) return false;
  if (announcement.endsAt && time >= Date.parse(announcement.endsAt)) return false;
  return true;
}

export function announcementVersion(announcement: Announcement) {
  const source = `${announcement.text}|${announcement.link}`;
  let hash = 0;
  for (let index = 0; index < source.length; index += 1) {
    hash = (hash * 31 + source.charCodeAt(index)) | 0;
  }
  return (hash >>> 0).toString(36);
}
