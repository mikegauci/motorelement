import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Mail } from "lucide-react";
import { requireAdmin } from "@/lib/auth/admin";
import { isUuid } from "@/lib/admin/list";
import { getContactMessagesByEmail } from "@/lib/supabase/queries/contactMessages";
import {
  getCustomerEvents,
  getCustomerSummary,
  getCustomerTagCounts,
} from "@/lib/supabase/queries/customers";
import { getOrdersByCustomer } from "@/lib/supabase/queries/orders";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { Panel, Row, Section } from "@/components/admin/ui/Detail";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { buttonClass } from "@/components/admin/ui/classes";
import { CustomerEditButton } from "@/components/admin/customers/CustomerEditButton";
import { CustomerConsentButton } from "@/components/admin/customers/CustomerConsentButton";
import { CustomerNoteForm } from "@/components/admin/customers/CustomerNoteForm";
import { CustomerPrivacyActions } from "@/components/admin/customers/CustomerPrivacyActions";
import { CustomerTagsEditor } from "@/components/admin/customers/CustomerTagsEditor";
import {
  MESSAGE_STATUS_TONES,
  customerEventTone,
} from "@/components/admin/customers/format";
import {
  ORDER_STATUS_TONES,
  formatCents,
  formatDate,
  formatDateTime,
  humanize,
} from "@/components/admin/orders/format";

export const dynamic = "force-dynamic";

export default async function AdminCustomerPage({ params }: { params: { id: string } }) {
  await requireAdmin();
  if (!isUuid(params.id)) notFound();
  const { data: customer, error } = await getCustomerSummary(params.id);
  if (error) {
    return (
      <AdminPage title="Customer">
        <AdminError message={error} />
      </AdminPage>
    );
  }
  if (!customer) notFound();

  const anonymised = Boolean(customer.anonymisedAt);
  const [orders, events, messages, tagCounts] = await Promise.all([
    getOrdersByCustomer(customer.id),
    getCustomerEvents(customer.id),
    anonymised
      ? Promise.resolve({ data: [], error: null })
      : getContactMessagesByEmail(customer.email),
    getCustomerTagCounts(),
  ]);

  return (
    <AdminPage
      title={anonymised ? "Anonymised customer" : customer.name || "Customer"}
      description={
        <span className="flex flex-wrap items-center gap-2">
          {!anonymised && <span className="break-all font-mono">{customer.email}</span>}
          {customer.marketingConsent && <StatusBadge tone="success">Marketing opt-in</StatusBadge>}
          {anonymised && <StatusBadge tone="danger">Anonymised</StatusBadge>}
          <span>Joined {formatDate(customer.createdAt)}</span>
        </span>
      }
      actions={
        <>
          <Link href="/admin/customers" className={buttonClass.secondary}>
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Customers
          </Link>
          {!anonymised && (
            <a href={`mailto:${customer.email}`} className={buttonClass.secondary}>
              <Mail className="h-4 w-4" aria-hidden />
              Email
            </a>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-10">
        <div className="grid gap-4 md:grid-cols-3">
          <Panel title="Value">
            <Row label="Lifetime value">
              <span className="font-mono">{formatCents(customer.ltvCents)}</span>
            </Row>
            <Row label="Paid">
              <span className="font-mono">{formatCents(customer.grossCents)}</span>
            </Row>
            <Row label="Refunded">
              <span className="font-mono">{formatCents(customer.refundedCents)}</span>
            </Row>
            <Row label="Orders">{customer.orderCount}</Row>
            <Row label="Channels">
              {customer.channels.length ? customer.channels.join(", ") : "—"}
            </Row>
            <Row label="First order">
              {customer.firstOrderAt ? formatDate(customer.firstOrderAt) : "—"}
            </Row>
            <Row label="Last order">
              {customer.lastOrderAt ? formatDate(customer.lastOrderAt) : "—"}
            </Row>
          </Panel>

          <Panel title="Marketing consent">
            <Row label="Status">
              {customer.marketingConsent ? (
                <StatusBadge tone="success">Opted in</StatusBadge>
              ) : (
                <StatusBadge>Not opted in</StatusBadge>
              )}
            </Row>
            {customer.marketingConsentSource && (
              <Row label="Source">{customer.marketingConsentSource}</Row>
            )}
            {customer.marketingConsentAt && (
              <Row label="Changed">{formatDateTime(customer.marketingConsentAt)}</Row>
            )}
            {!anonymised && (
              <div className="mt-2">
                <CustomerConsentButton
                  customerId={customer.id}
                  consent={customer.marketingConsent}
                />
              </div>
            )}
          </Panel>

          <Panel title="Profile">
            <Row label="Name">{customer.name || "—"}</Row>
            {!anonymised && (
              <div className="mt-2 flex flex-wrap gap-2">
                <CustomerEditButton customer={customer} />
              </div>
            )}
            <div className="mt-3">
              <CustomerPrivacyActions
                customerId={customer.id}
                email={customer.email}
                anonymised={anonymised}
              />
            </div>
          </Panel>
        </div>

        <Section title="Tags">
          {tagCounts.error && <AdminError message={tagCounts.error} />}
          <CustomerTagsEditor
            customerId={customer.id}
            tags={customer.tags}
            suggestions={(tagCounts.data ?? []).map((row) => row.tag)}
            disabled={anonymised}
          />
        </Section>

        <Section title={`Orders (${orders.data?.length ?? 0})`}>
          {orders.error && <AdminError message={orders.error} />}
          {orders.data?.length === 0 && (
            <p className="font-body text-sm text-muted">No orders linked to this customer.</p>
          )}
          <ul className="flex flex-col divide-y divide-border border border-border">
            {(orders.data ?? []).map((order) => (
              <li key={order.id}>
                <Link
                  href={`/admin/orders/${order.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-white/5"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm text-white">{order.id.slice(0, 8)}</span>
                    <StatusBadge tone={ORDER_STATUS_TONES[order.status] ?? "neutral"}>
                      {humanize(order.status)}
                    </StatusBadge>
                    <StatusBadge tone={order.channel === "web" ? "neutral" : "attention"}>
                      {order.channel}
                      {order.externalOrderId ? ` #${order.externalOrderId}` : ""}
                    </StatusBadge>
                  </span>
                  <span className="flex items-center gap-4 font-body text-sm text-muted">
                    <span>{formatDate(order.paidAt ?? order.createdAt)}</span>
                    <span className="font-mono text-white">
                      {formatCents(order.total - order.amountDiscount)}
                      {order.amountRefunded > 0 && (
                        <span className="text-muted"> (−{formatCents(order.amountRefunded)})</span>
                      )}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>

        <div className="grid gap-10 lg:grid-cols-[2fr_1fr]">
          <Section title="Timeline">
            {!anonymised && (
              <div className="mb-6">
                <CustomerNoteForm customerId={customer.id} />
              </div>
            )}
            {events.error && <AdminError message={events.error} />}
            <ol className="flex flex-col">
              {(events.data ?? []).map((event) => {
                const admin = typeof event.data.admin === "string" ? event.data.admin : null;
                return (
                  <li
                    key={event.id}
                    className="flex flex-col gap-1 border-l border-border py-3 pl-4"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge tone={customerEventTone(event.type)}>
                        {humanize(event.type)}
                      </StatusBadge>
                      <span className="font-body text-xs text-muted">
                        {formatDateTime(event.createdAt)}
                        {admin ? ` · ${admin}` : ""}
                      </span>
                    </div>
                    {event.message && (
                      <p className="whitespace-pre-wrap break-words font-body text-sm text-white">
                        {event.message}
                      </p>
                    )}
                  </li>
                );
              })}
              {events.data?.length === 0 && (
                <li className="font-body text-sm text-muted">No notes or changes yet.</li>
              )}
            </ol>
          </Section>

          <Section title="Messages">
            {messages.error && <AdminError message={messages.error} />}
            {messages.data?.length === 0 && (
              <p className="font-body text-sm text-muted">No contact-form messages.</p>
            )}
            <ul className="flex flex-col gap-3">
              {(messages.data ?? []).map((message) => (
                <li key={message.id}>
                  <Link
                    href={`/admin/messages/${message.id}`}
                    className="flex flex-col gap-1 border border-border p-3 transition-colors hover:bg-white/5"
                  >
                    <span className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-sub text-xs font-bold uppercase tracking-widest text-white">
                        {message.subject || "No subject"}
                      </span>
                      <StatusBadge tone={MESSAGE_STATUS_TONES[message.status]}>
                        {message.status}
                      </StatusBadge>
                    </span>
                    <span className="line-clamp-2 font-body text-sm text-muted">
                      {message.message}
                    </span>
                    <span className="font-body text-xs text-muted">
                      {formatDateTime(message.createdAt)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
        </div>
      </div>
    </AdminPage>
  );
}
