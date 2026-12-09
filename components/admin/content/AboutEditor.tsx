"use client";

import type { ContentData } from "@/lib/content/schemas";
import { Section } from "@/components/admin/ui/Detail";
import { EditorCard, IconSelect, MoveButtons, SaveBar, TextInput, moveItem, useContentEditor } from "./fields";
import { IconCardsEditor } from "./HomepageEditors";

type About = ContentData<"about">;

export function AboutEditor({ initial }: { initial: About }) {
  const { value, update, dirty, pending, save } = useContentEditor("about", initial);
  const setPath = (index: number, patch: Partial<About["craftPaths"][number]>) =>
    update({ craftPaths: value.craftPaths.map((path, i) => (i === index ? { ...path, ...patch } : path)) });

  return (
    <div className="flex flex-col gap-10">
      <Section title="Hero">
        <div className="grid gap-4 md:grid-cols-3">
          <TextInput label="Brand line" value={value.heroBrand} onChange={(heroBrand) => update({ heroBrand })} maxLength={60} />
          <TextInput label="Headline line 1" value={value.heroLine1} onChange={(heroLine1) => update({ heroLine1 })} maxLength={40} />
          <TextInput label="Headline line 2 (red)" value={value.heroLine2} onChange={(heroLine2) => update({ heroLine2 })} maxLength={40} />
        </div>
        <div className="mt-4">
          <TextInput label="Paragraph" value={value.heroBody} onChange={(heroBody) => update({ heroBody })} maxLength={400} rows={3} />
        </div>
      </Section>

      <Section title="Origin story">
        <div className="grid gap-4 md:grid-cols-2">
          <TextInput label="Eyebrow" value={value.originEyebrow} onChange={(originEyebrow) => update({ originEyebrow })} maxLength={60} />
          <TextInput label="Title" value={value.originTitle} onChange={(originTitle) => update({ originTitle })} maxLength={80} />
        </div>
        <div className="mt-4">
          <TextInput
            label="Story"
            value={value.originBody}
            onChange={(originBody) => update({ originBody })}
            maxLength={4000}
            rows={10}
            hint="Leave a blank line between paragraphs."
          />
        </div>
      </Section>

      <Section title="The craft">
        <div className="grid gap-4 md:grid-cols-3">
          <TextInput label="Eyebrow" value={value.craftEyebrow} onChange={(craftEyebrow) => update({ craftEyebrow })} maxLength={60} />
          <TextInput label="Title" value={value.craftTitle} onChange={(craftTitle) => update({ craftTitle })} maxLength={80} />
          <TextInput label="Subtitle" value={value.craftSubtitle} onChange={(craftSubtitle) => update({ craftSubtitle })} maxLength={300} />
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {value.craftPaths.map((path, index) => (
            <EditorCard key={index} title={`Path ${index + 1}`}>
              <MoveButtons
                index={index}
                count={value.craftPaths.length}
                label={`path ${index + 1}`}
                onMove={(from, to) => update({ craftPaths: moveItem(value.craftPaths, from, to) })}
              />
              <TextInput label="Title" value={path.title} onChange={(title) => setPath(index, { title })} maxLength={60} />
              <TextInput label="Description" value={path.description} onChange={(description) => setPath(index, { description })} maxLength={500} rows={4} />
              <IconSelect value={path.icon} onChange={(icon) => setPath(index, { icon })} />
            </EditorCard>
          ))}
        </div>
      </Section>

      <Section title="Values">
        <div className="grid gap-4 md:grid-cols-3">
          <TextInput label="Eyebrow" value={value.valuesEyebrow} onChange={(valuesEyebrow) => update({ valuesEyebrow })} maxLength={60} />
          <TextInput label="Title" value={value.valuesTitle} onChange={(valuesTitle) => update({ valuesTitle })} maxLength={80} />
          <TextInput label="Subtitle" value={value.valuesSubtitle} onChange={(valuesSubtitle) => update({ valuesSubtitle })} maxLength={300} />
        </div>
        <div className="mt-4">
          <IconCardsEditor cards={value.values} onChange={(values) => update({ values })} noun="Value" />
        </div>
      </Section>

      <div className="sticky bottom-0 -mx-4 border-t border-border bg-void/95 px-4 py-4 sm:-mx-6 sm:px-6">
        <SaveBar dirty={dirty} pending={pending} onSave={save} />
      </div>
    </div>
  );
}
