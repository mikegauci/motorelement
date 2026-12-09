"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2 } from "lucide-react";
import {
  createFaqGroupAction,
  deleteFaqGroupAction,
  deleteFaqItemAction,
  reorderFaqGroupsAction,
  reorderFaqItemsAction,
  reorderHomeFaqsAction,
  saveFaqItemAction,
  updateFaqGroupAction,
} from "@/app/(admin)/admin/content/actions";
import type { AdminFaqGroup, AdminFaqItem } from "@/lib/supabase/queries/content";
import { TOKEN_HELP } from "@/lib/content/tokens";
import { Modal } from "@/components/admin/ui/Modal";
import { ConfirmDialog } from "@/components/admin/ui/ConfirmDialog";
import { Section } from "@/components/admin/ui/Detail";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { buttonClass, inputClass, labelClass } from "@/components/admin/ui/classes";
import { useAdminAction } from "@/components/admin/ui/useAdminAction";
import { MoveButtons, TextInput, Toggle, moveItem } from "./fields";

interface ItemDraft {
  id?: string;
  groupId: string;
  question: string;
  answer: string;
  published: boolean;
  showOnHome: boolean;
}

interface GroupDraft {
  id?: string;
  slug: string;
  title: string;
}

type PendingDelete = { kind: "item"; item: AdminFaqItem } | { kind: "group"; group: AdminFaqGroup };

export function FaqManager({ groups }: { groups: AdminFaqGroup[] }) {
  const router = useRouter();
  const refresh = () => router.refresh();
  const [itemDraft, setItemDraft] = useState<ItemDraft | null>(null);
  const [groupDraft, setGroupDraft] = useState<GroupDraft | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);

  const saveItem = useAdminAction(saveFaqItemAction, {
    onSuccess: () => {
      setItemDraft(null);
      refresh();
    },
  });
  const createGroup = useAdminAction(createFaqGroupAction, {
    onSuccess: () => {
      setGroupDraft(null);
      refresh();
    },
  });
  const updateGroup = useAdminAction(updateFaqGroupAction, {
    onSuccess: () => {
      setGroupDraft(null);
      refresh();
    },
  });
  const deleteItem = useAdminAction(deleteFaqItemAction, {
    onSuccess: () => {
      setPendingDelete(null);
      refresh();
    },
  });
  const deleteGroup = useAdminAction(deleteFaqGroupAction, {
    onSuccess: () => {
      setPendingDelete(null);
      refresh();
    },
  });
  const reorderGroups = useAdminAction(reorderFaqGroupsAction, { onSuccess: refresh });
  const reorderItems = useAdminAction(reorderFaqItemsAction, { onSuccess: refresh });
  const reorderHome = useAdminAction(reorderHomeFaqsAction, { onSuccess: refresh });
  const busy = reorderGroups.pending || reorderItems.pending || reorderHome.pending || saveItem.pending;

  const homeItems = groups
    .flatMap((group) => group.items)
    .filter((item) => item.homePosition !== null)
    .sort((a, b) => (a.homePosition ?? 0) - (b.homePosition ?? 0));

  const editItem = (item: AdminFaqItem) =>
    setItemDraft({
      id: item.id,
      groupId: item.groupId,
      question: item.question,
      answer: item.answer,
      published: item.published,
      showOnHome: item.homePosition !== null,
    });

  const removeFromHome = (item: AdminFaqItem) =>
    saveItem.run({
      id: item.id,
      groupId: item.groupId,
      question: item.question,
      answer: item.answer,
      published: item.published,
      showOnHome: false,
    });

  return (
    <div className="flex flex-col gap-10">
      <Section
        title="Homepage FAQ"
        description="Questions ticked “Show on homepage”, in the order shown on the homepage."
      >
        {homeItems.length === 0 ? (
          <p className="font-body text-sm text-muted">No questions on the homepage. The FAQ section is hidden.</p>
        ) : (
          <ol className="flex flex-col divide-y divide-border border border-border">
            {homeItems.map((item, index) => (
              <li key={item.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <MoveButtons
                  index={index}
                  count={homeItems.length}
                  label={item.question}
                  disabled={busy}
                  onMove={(from, to) =>
                    reorderHome.run({ orderedIds: moveItem(homeItems, from, to).map((entry) => entry.id) })
                  }
                />
                <span className="order-first min-w-0 basis-full font-body text-sm text-white sm:order-none sm:basis-0 sm:flex-1">{item.question}</span>
                {!item.published && <StatusBadge tone="warning">Hidden</StatusBadge>}
                <button type="button" onClick={() => removeFromHome(item)} disabled={busy} className={buttonClass.ghost}>
                  Remove from homepage
                </button>
              </li>
            ))}
          </ol>
        )}
      </Section>

      <Section
        title="FAQ page"
        description="Groups and questions on /faq. Hidden questions are not shown anywhere."
        actions={
          <button type="button" onClick={() => setGroupDraft({ slug: "", title: "" })} className={buttonClass.secondary}>
            <Plus className="h-4 w-4" aria-hidden />
            Add group
          </button>
        }
      >
        <div className="flex flex-col gap-8">
          {groups.map((group, groupIndex) => (
            <div key={group.id} className="border border-border">
              <div className="flex flex-wrap items-center gap-3 border-b border-border bg-carbon/40 px-4 py-3">
                <MoveButtons
                  index={groupIndex}
                  count={groups.length}
                  label={`group ${group.title}`}
                  disabled={busy}
                  onMove={(from, to) =>
                    reorderGroups.run({ orderedIds: moveItem(groups, from, to).map((entry) => entry.id) })
                  }
                />
                <div className="min-w-0 flex-1">
                  <p className="font-sub text-sm font-bold uppercase tracking-widest text-white">{group.title}</p>
                  <p className="font-mono text-xs text-muted">/faq#{group.slug}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setGroupDraft({ id: group.id, slug: group.slug, title: group.title })}
                  className={buttonClass.ghost}
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden />
                  Rename
                </button>
                <button
                  type="button"
                  onClick={() => setPendingDelete({ kind: "group", group })}
                  disabled={group.items.length > 0}
                  title={group.items.length > 0 ? "Move or delete its questions first" : undefined}
                  className={buttonClass.ghost}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                  Delete
                </button>
              </div>
              <ul className="flex flex-col divide-y divide-border">
                {group.items.map((item, index) => (
                  <li key={item.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <MoveButtons
                      index={index}
                      count={group.items.length}
                      label={item.question}
                      disabled={busy}
                      onMove={(from, to) =>
                        reorderItems.run({ orderedIds: moveItem(group.items, from, to).map((entry) => entry.id) })
                      }
                    />
                    <span className="order-first min-w-0 basis-full font-body text-sm text-white sm:order-none sm:basis-0 sm:flex-1">{item.question}</span>
                    {item.homePosition !== null && <StatusBadge tone="info">Homepage</StatusBadge>}
                    {!item.published && <StatusBadge tone="warning">Hidden</StatusBadge>}
                    <button type="button" onClick={() => editItem(item)} className={buttonClass.ghost}>
                      <Pencil className="h-3.5 w-3.5" aria-hidden />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDelete({ kind: "item", item })}
                      aria-label={`Delete ${item.question}`}
                      className={buttonClass.ghost}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </li>
                ))}
                <li className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() =>
                      setItemDraft({ groupId: group.id, question: "", answer: "", published: true, showOnHome: false })
                    }
                    className={buttonClass.ghost}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden />
                    Add question
                  </button>
                </li>
              </ul>
            </div>
          ))}
        </div>
      </Section>

      <Modal
        open={itemDraft !== null}
        onClose={() => setItemDraft(null)}
        title={itemDraft?.id ? "Edit question" : "Add question"}
      >
        {itemDraft && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="faq-group" className={labelClass}>
                Group
              </label>
              <select
                id="faq-group"
                value={itemDraft.groupId}
                onChange={(event) => setItemDraft({ ...itemDraft, groupId: event.target.value })}
                className={inputClass}
              >
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.title}
                  </option>
                ))}
              </select>
            </div>
            <TextInput
              label="Question"
              value={itemDraft.question}
              onChange={(question) => setItemDraft({ ...itemDraft, question })}
              maxLength={300}
            />
            <TextInput
              label="Answer"
              value={itemDraft.answer}
              onChange={(answer) => setItemDraft({ ...itemDraft, answer })}
              maxLength={4000}
              rows={7}
              hint={`Plain text. Live values: ${TOKEN_HELP.slice(0, 4).join(" · ")}`}
            />
            <div className="flex flex-wrap gap-6">
              <Toggle
                label="Published"
                checked={itemDraft.published}
                onChange={(published) => setItemDraft({ ...itemDraft, published })}
              />
              <Toggle
                label="Show on homepage"
                checked={itemDraft.showOnHome}
                onChange={(showOnHome) => setItemDraft({ ...itemDraft, showOnHome })}
              />
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setItemDraft(null)} className={buttonClass.secondary}>
                Cancel
              </button>
              <button
                type="button"
                onClick={() => saveItem.run(itemDraft)}
                disabled={saveItem.pending}
                className={buttonClass.primary}
              >
                Save and publish
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={groupDraft !== null}
        onClose={() => setGroupDraft(null)}
        title={groupDraft?.id ? "Rename group" : "Add group"}
      >
        {groupDraft && (
          <div className="flex flex-col gap-4">
            <TextInput
              label="Title"
              value={groupDraft.title}
              onChange={(title) => setGroupDraft({ ...groupDraft, title })}
              maxLength={80}
            />
            <TextInput
              label="Anchor"
              value={groupDraft.slug}
              onChange={(slug) => setGroupDraft({ ...groupDraft, slug: slug.toLowerCase() })}
              maxLength={40}
              hint="Used in links like /faq#shipping. Lowercase letters, numbers and dashes."
            />
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setGroupDraft(null)} className={buttonClass.secondary}>
                Cancel
              </button>
              <button
                type="button"
                onClick={() =>
                  groupDraft.id
                    ? updateGroup.run({ id: groupDraft.id, slug: groupDraft.slug, title: groupDraft.title })
                    : createGroup.run({ slug: groupDraft.slug, title: groupDraft.title })
                }
                disabled={createGroup.pending || updateGroup.pending}
                className={buttonClass.primary}
              >
                Save
              </button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={pendingDelete !== null}
        title={pendingDelete?.kind === "group" ? "Delete group?" : "Delete question?"}
        description={
          pendingDelete?.kind === "group"
            ? `“${pendingDelete.group.title}” will be removed.`
            : pendingDelete
              ? `“${pendingDelete.item.question}” will be removed from the site. To hide it temporarily, untick Published instead.`
              : undefined
        }
        confirmLabel="Delete"
        tone="danger"
        pending={deleteItem.pending || deleteGroup.pending}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (!pendingDelete) return;
          if (pendingDelete.kind === "group") deleteGroup.run({ id: pendingDelete.group.id });
          else deleteItem.run({ id: pendingDelete.item.id });
        }}
      />
    </div>
  );
}
