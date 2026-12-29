"use client";

import { ANNOUNCEMENT_TONES, type AnnouncementTone, type ContentData } from "@/lib/content/schemas";
import { isAnnouncementLive } from "@/lib/content/announcement";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { inputClass, labelClass } from "@/components/admin/ui/classes";
import { SaveBar, TextInput, Toggle, useContentEditor } from "./fields";

const TONE_LABELS: Record<AnnouncementTone, string> = {
  ignition: "Ignition red",
  obsidian: "Obsidian (dark)",
  white: "White",
};

const TONE_PREVIEW: Record<AnnouncementTone, string> = {
  ignition: "bg-ignition text-white",
  obsidian: "border border-border bg-obsidian text-white",
  white: "bg-white text-void",
};

function toLocalInput(iso: string) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function fromLocalInput(local: string) {
  if (!local) return "";
  const date = new Date(local);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

export function AnnouncementEditor({ initial }: { initial: ContentData<"announcement"> }) {
  const { value, update, dirty, pending, save } = useContentEditor("announcement", initial);
  const now = new Date();
  const live = isAnnouncementLive(value, now);
  const scheduled = value.enabled && value.text && !live && value.startsAt && Date.parse(value.startsAt) > now.getTime();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-4">
        <Toggle label="Show the bar" checked={value.enabled} onChange={(enabled) => update({ enabled })} />
        <StatusBadge tone={live ? "success" : scheduled ? "warning" : "neutral"}>
          {live ? "Live now" : scheduled ? "Scheduled" : "Not showing"}
        </StatusBadge>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <TextInput label="Message" value={value.text} onChange={(text) => update({ text })} maxLength={160} />
        <TextInput
          label="Link (optional)"
          value={value.link}
          onChange={(link) => update({ link })}
          maxLength={500}
          placeholder="/shipping or https://…"
        />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="announcement-tone" className={labelClass}>
            Colour
          </label>
          <select
            id="announcement-tone"
            value={value.tone}
            onChange={(event) => update({ tone: event.target.value as AnnouncementTone })}
            className={inputClass}
          >
            {ANNOUNCEMENT_TONES.map((tone) => (
              <option key={tone} value={tone}>
                {TONE_LABELS[tone]}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-end pb-2">
          <Toggle
            label="Visitors can dismiss it"
            checked={value.dismissible}
            onChange={(dismissible) => update({ dismissible })}
          />
        </div>
        <TextInput
          label="Start (optional)"
          type="datetime-local"
          value={toLocalInput(value.startsAt)}
          onChange={(local) => update({ startsAt: fromLocalInput(local) })}
          hint="Your local time. Empty = start now."
        />
        <TextInput
          label="End (optional)"
          type="datetime-local"
          value={toLocalInput(value.endsAt)}
          onChange={(local) => update({ endsAt: fromLocalInput(local) })}
          hint="Empty = no end date."
        />
      </div>

      <div className="flex flex-col gap-2">
        <p className={labelClass}>Preview</p>
        <div className={`px-10 py-2 text-center font-sub text-xs font-bold uppercase tracking-widest sm:text-sm ${TONE_PREVIEW[value.tone]}`}>
          {value.text || "Your message"}
        </div>
        <p className="font-body text-xs text-muted">
          Dismissed bars stay hidden for that visitor until you change the message or link. Schedules take
          effect within about 5 minutes.
        </p>
      </div>

      <SaveBar dirty={dirty} pending={pending} onSave={save} />
    </div>
  );
}
