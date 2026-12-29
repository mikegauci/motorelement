import { RecordActions } from "@/components/admin/ui/RecordNavigation";
import Link from "next/link";
import { notFound } from "next/navigation";
import { User } from "lucide-react";
import { requireAdmin } from "@/lib/auth/admin";
import { buildListHref, isUuid, type SearchParams } from "@/lib/admin/list";
import { getContactMessage } from "@/lib/supabase/queries/contactMessages";
import { getCustomerIdByEmail } from "@/lib/supabase/queries/customers";
import { listContactReplies, listSavedReplies } from "@/lib/supabase/queries/contactReplies";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { Panel, Row } from "@/components/admin/ui/Detail";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { buttonClass } from "@/components/admin/ui/classes";
import { MarkReadOnOpen } from "@/components/admin/messages/MarkReadOnOpen";
import { ReplyForm } from "@/components/admin/messages/ReplyForm";
import { MessageStatusActions } from "@/components/admin/messages/MessageStatusActions";
import { MESSAGE_STATUS_TONES } from "@/components/admin/customers/format";
import { formatDateTime } from "@/components/admin/orders/format";

export const dynamic = "force-dynamic";

export default async function AdminMessagePage({ params: pendingParams, searchParams }: { searchParams: Promise<SearchParams>; params: Promise<{ id: string }> }) {
  const params = await pendingParams;
  const query = buildListHref("", await searchParams, {});
  await requireAdmin();
  if (!isUuid(params.id)) notFound();
  const { data: loaded, error } = await getContactMessage(params.id);
  if (error) {
    return (
      <AdminPage title="Message">
        <AdminError message={error} />
      </AdminPage>
    );
  }
  if (!loaded) notFound();

  const message = loaded;

  const redacted = message.email === "redacted@invalid";
  const customerId = redacted ? null : await getCustomerIdByEmail(message.email);

  const [replies, saved] = await Promise.all([listContactReplies([message.id]), listSavedReplies()]);

  return (
    <AdminPage
      title={message.subject || "No subject"}
      description={
        <span className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={MESSAGE_STATUS_TONES[message.status]}>{message.status}</StatusBadge>
          <span>{formatDateTime(message.createdAt)}</span>
        </span>
      }
      actions={
        <>
          <RecordActions path="/admin/messages" label="Messages" id={message.id} query={query} />
          <MessageStatusActions id={message.id} status={message.status} />
        </>
      }
    >
      {message.status === "new" && <MarkReadOnOpen id={message.id} />}
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="whitespace-pre-wrap break-words border border-border p-5 font-body text-sm leading-relaxed text-white">
            {message.message}
          </div>
          {(replies.data ?? []).map((reply) => (
            <div key={reply.id} className="border border-border bg-obsidian p-5">
              <p className="mb-3 flex flex-wrap items-center gap-2 font-body text-xs text-muted">
                <StatusBadge tone={reply.status === "sent" ? "success" : reply.status === "failed" ? "danger" : "warning"}>
                  {reply.status === "sent" ? "Reply sent" : reply.status === "failed" ? "Reply not sent" : "Sending"}
                </StatusBadge>
                {formatDateTime(reply.createdAt)} · {reply.sentBy}
              </p>
              <div className="whitespace-pre-wrap break-words font-body text-sm leading-relaxed text-white">
                {reply.body}
              </div>
              {reply.error && <p className="mt-3 font-body text-xs text-redline">{reply.error}</p>}
            </div>
          ))}
          {replies.error && <AdminError message={replies.error} />}
          {!redacted && (
            <ReplyForm id={message.id} name={message.name} orderNumber={message.orderNumber} saved={saved.data ?? []} />
          )}
        </div>
        <div className="flex flex-col gap-4">
          <Panel title="From">
            <span>{message.name}</span>
            <span className="break-all font-mono text-xs text-muted">{message.email}</span>
            {customerId ? (
              <Link
                href={`/admin/customers/${customerId}`}
                className={`${buttonClass.ghost} mt-2 self-start`}
              >
                <User className="h-3.5 w-3.5" aria-hidden />
                Customer profile
              </Link>
            ) : (
              <span className="mt-1 text-xs text-muted">No customer with this email.</span>
            )}
          </Panel>
          <Panel title="Details">
            <Row label="Order #">{message.orderNumber || "—"}</Row>
            <Row label="Forwarded to inbox">{message.emailStatus}</Row>
            {message.statusChangedAt && (
              <Row label="Status changed">
                {formatDateTime(message.statusChangedAt)}
                {message.statusChangedBy ? ` · ${message.statusChangedBy}` : ""}
              </Row>
            )}
          </Panel>
          <p className="font-body text-xs text-muted">
            Replies go out from the shop&apos;s address. If the customer answers, their email goes to the info@ inbox.
          </p>
        </div>
      </div>
    </AdminPage>
  );
}
