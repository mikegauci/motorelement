import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "@/lib/auth/admin";
import { listSavedReplies } from "@/lib/supabase/queries/contactReplies";
import { SavedReplyEditor } from "@/components/admin/messages/SavedReplyEditor";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { Section } from "@/components/admin/ui/Detail";
import { buttonClass } from "@/components/admin/ui/classes";

export const dynamic = "force-dynamic";

export default async function SavedRepliesPage() {
  await requireAdmin();
  const { data, error } = await listSavedReplies();

  return (
    <AdminPage
      title="Saved replies"
      description="Ready answers you can pick when replying to a message."
      actions={
        <Link href="/admin/messages" className={buttonClass.secondary}>
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Messages
        </Link>
      }
    >
      <div className="flex flex-col gap-5">
        {error && <AdminError message={error} />}
        <Section title="New reply">
          <SavedReplyEditor />
        </Section>
        {(data ?? []).map((reply) => (
          <Section key={reply.id} title={reply.title}>
            <SavedReplyEditor reply={reply} />
          </Section>
        ))}
      </div>
    </AdminPage>
  );
}
