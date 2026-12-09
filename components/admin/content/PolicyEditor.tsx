"use client";

import { Plus, Trash2 } from "lucide-react";
import type { ContentData, PolicySlug } from "@/lib/content/schemas";
import { TOKEN_HELP } from "@/lib/content/tokens";
import { buttonClass } from "@/components/admin/ui/classes";
import { EditorCard, MoveButtons, SaveBar, TextInput, moveItem, useContentEditor } from "./fields";

type Policy = ContentData<"policy_shipping">;
type PolicySection = Policy["sections"][number];

const MAX_SECTIONS = 30;

export function PolicyEditor({ slug, initial }: { slug: PolicySlug; initial: Policy }) {
  const { value, update, dirty, pending, save } = useContentEditor(`policy_${slug}`, initial);
  const setSection = (index: number, patch: Partial<PolicySection>) =>
    update({ sections: value.sections.map((section, i) => (i === index ? { ...section, ...patch } : section)) });

  return (
    <div className="flex flex-col gap-6">
      <div className="border border-border bg-carbon/40 p-4 font-body text-xs leading-relaxed text-muted">
        <p className="text-white">Formatting</p>
        <p className="mt-1">
          Blank line = new paragraph · lines starting with <code>- </code> = bullet list · <code>**bold**</code> ·{" "}
          <code>[link text](/contact)</code> · <code>[TO CONFIRM: note]</code> shows an amber marker.
        </p>
        <p className="mt-1">Live values: {TOKEN_HELP.join(" · ")}</p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <TextInput label="Eyebrow" value={value.eyebrow} onChange={(eyebrow) => update({ eyebrow })} maxLength={40} />
        <TextInput label="Title" value={value.title} onChange={(title) => update({ title })} maxLength={80} />
        <TextInput
          label="Last updated"
          value={value.updated}
          onChange={(updated) => update({ updated })}
          maxLength={60}
          hint="Shown under the title. Leave empty to hide."
        />
      </div>
      <TextInput label="Intro" value={value.intro} onChange={(intro) => update({ intro })} maxLength={4000} rows={3} />

      <div className="flex flex-col gap-4">
        {value.sections.map((section, index) => (
          <EditorCard key={index} title={`Section ${index + 1}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <MoveButtons
                index={index}
                count={value.sections.length}
                label={`section ${index + 1}`}
                onMove={(from, to) => update({ sections: moveItem(value.sections, from, to) })}
              />
              <button
                type="button"
                onClick={() => update({ sections: value.sections.filter((_, i) => i !== index) })}
                disabled={value.sections.length === 1}
                className={buttonClass.ghost}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden />
                Remove
              </button>
            </div>
            <div className="grid gap-4 md:grid-cols-[1fr_200px]">
              <TextInput label="Heading" value={section.title} onChange={(title) => setSection(index, { title })} maxLength={120} />
              <TextInput
                label="Anchor (optional)"
                value={section.anchor}
                onChange={(anchor) => setSection(index, { anchor: anchor.toLowerCase() })}
                maxLength={40}
                hint={section.anchor ? `/${slug}#${section.anchor}` : "e.g. cookies"}
              />
            </div>
            <TextInput label="Body" value={section.body} onChange={(body) => setSection(index, { body })} maxLength={8000} rows={8} />
          </EditorCard>
        ))}
        <button
          type="button"
          onClick={() => update({ sections: [...value.sections, { anchor: "", title: "New section", body: "Write the section here." }] })}
          disabled={value.sections.length >= MAX_SECTIONS}
          className={`${buttonClass.secondary} self-start`}
        >
          <Plus className="h-4 w-4" aria-hidden />
          Add section
        </button>
      </div>

      <div className="sticky bottom-0 -mx-4 border-t border-border bg-void/95 px-4 py-4 sm:-mx-6 sm:px-6">
        <SaveBar dirty={dirty} pending={pending} onSave={save} />
      </div>
    </div>
  );
}
