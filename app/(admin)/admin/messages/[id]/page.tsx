import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Reply, User } from "lucide-react";
import { requireAdmin } from "@/lib/auth/admin";
import { isUuid } from "@/lib/admin/list";
import { getContactMessage } from "@/lib/supabase/queries/contactMessages";
import { getCustomerIdByEmail } from "@/lib/supabase/queries/customers";
import type { ContactMessage } from "@/types/customer";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { Panel, Row } from "@/components/admin/ui/Detail";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { buttonClass } from "@/components/admin/ui/classes";
import { MarkReadOnOpen } from "@/components/admin/messages/MarkReadOnOpen";
import { MessageStatusActions } from "@/components/admin/messages/MessageStatusActions";
import { MESSAGE_STATUS_TONES } from "@/components/admin/customers/format";
import { formatDateTime } from "@/components/admin/orders/format";

export const dynamic = "force-dynamic";

function replyHref(message: ContactMessage) {
  const subject = `Re: ${message.subject || "Your message to Motor Element"}`;
  const quoted = message.message
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
  const body = `Hi ${message.name.split(" ")[0]},\n\n\n\n${quoted}`;
  return `mailto:${message.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export default async function AdminMessagePage({ params }: { params: { id: string } }) {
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
          <Link href="/admin/messages" className={buttonClass.secondary}>
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Messages
          </Link>
          {!redacted && (
            <a href={replyHref(message)} className={buttonClass.primary}>
              <Reply className="h-4 w-4" aria-hidden />
              Reply
            </a>
          )}
          <MessageStatusActions id={message.id} status={message.status} />
        </>
      }
    >
      {message.status === "new" && <MarkReadOnOpen id={message.id} />}
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="whitespace-pre-wrap break-words border border-border p-5 font-body text-sm leading-relaxed text-white">
          {message.message}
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
            Reply opens your mail app. Send from info@ so the thread stays in the shared inbox,
            then mark it replied.
          </p>
        </div>
      </div>
    </AdminPage>
  );
}
