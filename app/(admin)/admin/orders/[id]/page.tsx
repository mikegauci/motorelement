import { CopyButton } from "@/components/admin/ui/ListControls";
import { RecordActions } from "@/components/admin/ui/RecordNavigation";
import { renderTime } from "@/lib/renderTime";
import type { ReactNode } from "react";
import { orderRef } from "@/lib/orders/orderRef";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, ExternalLink } from "lucide-react";
import { requireAdmin } from "@/lib/auth/admin";
import { buildListHref, isUuid, type SearchParams } from "@/lib/admin/list";
import {
  canCancelOrder,
  canMarkDelivered,
  canRefundOrder,
  canRetryFulfillment,
} from "@/lib/orders/adminOperations";
import { canEditOrder, editableVariants } from "@/lib/orders/edits";
import { orderProfit } from "@/lib/orders/profit";
import { getOrderCosts } from "@/lib/supabase/queries/orderCosts";
import { awaitsPrintifyApproval, PRINTIFY_ORDERS_URL } from "@/lib/orders/approval";
import { isPrintifyCancellable } from "@/lib/printify/helpers";
import { isPrintifyDryRun } from "@/lib/printify/client";
import { downloadFileSource } from "@/lib/shop/downloadArtwork";
import { shippingLabel } from "@/lib/shop/shipping";
import { oppositeSideLabel } from "@/lib/shop/oppositeSide";
import { designerSideLines, PRINT_SIDES } from "@/lib/shop/designerLayout";
import { getOrderRefundState, type OrderRefundState } from "@/lib/orders/refundState";
import { stripeDashboardUrl } from "@/lib/stripe/refunds";
import {
  getOrderEmails,
  getOrderEvents,
  getOrderForAdmin,
} from "@/lib/supabase/queries/orders";
import { SHIPPING_COUNTRIES } from "@/lib/shop/siteInfo";
import { isWallArt } from "@/lib/shop/wallArt";
import { isListable, listingIdsForItems } from "@/lib/customersCorner/listings";
import { listingFeeLabel } from "@/lib/customersCorner/fees";
import { CORNER_ADMIN_PATH } from "@/lib/customersCorner/path";
import { getAdminVariants } from "@/lib/supabase/queries/catalog";
import { getProductsByIds } from "@/lib/supabase/queries/products";
import { ORDER_EMAIL_TYPES, type OrderEmailType } from "@/lib/email/templates/orderEmails";
import { renderOrderEmailPreview } from "@/lib/email/sendOrderEmail";
import type { Order, OrderItem } from "@/types/order";
import type { Product } from "@/types/product";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { buttonClass } from "@/components/admin/ui/classes";
import { Panel, Row, Section } from "@/components/admin/ui/Detail";
import { OrderActions } from "@/components/admin/orders/OrderActions";
import { EditAddressButton, EditItemButton, type ItemOption } from "@/components/admin/orders/OrderEdits";
import { OrderNoteForm } from "@/components/admin/orders/OrderNoteForm";
import { ResendEmailButton } from "@/components/admin/orders/ResendEmailButton";
import { EmailPreviewThumbnail } from "@/components/admin/orders/EmailPreviewThumbnail";
import {
  DesignerArtworkPanel,
  type DesignerItemView,
} from "@/components/admin/orders/DesignerArtworkPanel";
import {
  ORDER_STATUS_TONES,
  eventTone,
  formatCents,
  formatDateTime,
  humanize,
} from "@/components/admin/orders/format";

export const dynamic = "force-dynamic";

const STALE_SENDING_MS = 10 * 60 * 1000;

function isOrderEmailType(type: string): type is OrderEmailType {
  return (ORDER_EMAIL_TYPES as string[]).includes(type);
}

async function loadEmailPreviews(order: Order, emails: { type: string }[]) {
  const types = Array.from(new Set(emails.map((email) => email.type))).filter(isOrderEmailType);
  const rendered = await Promise.all(
    types.map(async (type) => {
      try {
        const { subject, html } = await renderOrderEmailPreview(order, type);
        return [type, { subject, html }] as const;
      } catch (err) {
        console.error("[admin-order] email preview failed", order.id, type, err);
        return null;
      }
    })
  );
  return new Map<string, { subject: string; html: string }>(
    rendered.filter((entry) => entry !== null)
  );
}

function ExternalAnchor({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 underline decoration-border underline-offset-4 hover:text-ignition"
    >
      {children}
      <ExternalLink className="h-3 w-3" aria-hidden />
    </a>
  );
}

function hasRefundablePayment(order: Order) {
  return order.channel === "web" && !!order.paidAt && (!!order.stripePaymentId || order.giftCardAmount > 0);
}

async function loadRefundState(order: Order): Promise<OrderRefundState | null> {
  if (!hasRefundablePayment(order)) return null;
  try {
    return await getOrderRefundState(order);
  } catch (error) {
    console.error("[admin-order] Stripe lookup failed", order.id, error);
    return null;
  }
}

function itemTitle(item: OrderItem, product: Product | undefined) {
  return [item.customization?.listing?.name ?? product?.name ?? "Product", item.size, item.color].filter(Boolean).join(" · ");
}

function ItemCard({
  order,
  item,
  product,
  options,
  listingId,
}: {
  order: Order;
  item: OrderItem;
  product: Product | undefined;
  options: ItemOption[];
  listingId: string | undefined;
}) {
  const c = item.customization ?? {};
  const files: Array<{ label: string; href: string }> = [];
  if (item.frontArtworkUrl) files.push({ label: "Front print file", href: item.frontArtworkUrl });
  if (item.backArtworkUrl) files.push({ label: "Back print file", href: item.backArtworkUrl });
  if (downloadFileSource(item, "full")) {
    files.push({
      label: "HQ download: full design",
      href: `/api/admin/orders/${order.id}/files/${item.id}/full`,
    });
  }
  if (downloadFileSource(item, "car")) {
    files.push({
      label: "HQ download: car only",
      href: `/api/admin/orders/${order.id}/files/${item.id}/car`,
    });
  }
  if (downloadFileSource(item, "second-car")) {
    files.push({
      label: "HQ download: front car only",
      href: `/api/admin/orders/${order.id}/files/${item.id}/second-car`,
    });
  }
  const layout = c.designerLayout;
  const extras = [
    c.listing && "Customer's Corner design",
    c.listingFee && `${listingFeeLabel(c.listingFee.types)} · ${formatCents(c.listingFee.amount)}`,
    c.oppositeSide && oppositeSideLabel(c.oppositeSide, c.oppositeSideFee),
    item.downloadArtwork && "Digital download",
    item.includeSourceFiles && "Source files",
    item.designerPriority && "Priority",
    item.customersCornerOptIn && "Customer's Corner opt-in",
  ].filter(Boolean) as string[];

  return (
    <div className="flex flex-col gap-4 border border-border p-4 sm:flex-row">
      <div className="relative aspect-square w-full shrink-0 bg-carbon sm:w-40">
        {c.thumbnailUrl ? (
          <Image
            src={c.thumbnailUrl}
            alt={itemTitle(item, product)}
            fill
            sizes="(min-width: 640px) 160px, 100vw"
            className="object-contain"
          />
        ) : (
          <span className="absolute inset-0 flex items-center justify-center font-body text-xs text-muted">
            No preview
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="font-sub text-sm font-bold uppercase tracking-widest text-white">
              {itemTitle(item, product)}
            </p>
            <p className="mt-1 font-mono text-xs text-muted">
              {item.quantity} × {formatCents(item.price)}
              {item.addonsTotal > 0 && ` + ${formatCents(item.addonsTotal)} add-ons`}
              {" = "}
              {formatCents(item.lineTotal)}
            </p>
          </div>
          <StatusBadge tone={item.illustrationMode === "designer" ? "attention" : "info"}>
            {item.illustrationMode === "designer" ? "Designer" : "AI"}
          </StatusBadge>
        </div>
        {extras.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {extras.map((extra) => (
              <StatusBadge key={extra}>{extra}</StatusBadge>
            ))}
          </div>
        )}
        {(c.customerNotes || c.requestedText || c.textPlacement || c.customerPhotoUrl) && (
          <div className="flex flex-col gap-1 font-body text-sm">
            {c.artworkSide && <Row label="Artwork side">{c.artworkSide}</Row>}
            {c.requestedText && <Row label="Requested text">{c.requestedText}</Row>}
            {c.textPlacement && (
              <Row label="Text placement">
                {c.textPlacement}
                {c.textCorner ? ` · ${humanize(c.textCorner)}` : ""}
              </Row>
            )}
            {c.cornerImageSide && <Row label="Corner image side">{c.cornerImageSide}</Row>}
            {c.customerNotes && <Row label="Customer notes">{c.customerNotes}</Row>}
            {c.customerPhotoUrl && (
              <Row label="Customer photo">
                <ExternalAnchor href={c.customerPhotoUrl}>Open</ExternalAnchor>
              </Row>
            )}
            {c.aiArtworkUrl && (
              <Row label="AI artwork">
                <ExternalAnchor href={c.aiArtworkUrl}>Open</ExternalAnchor>
              </Row>
            )}
            {c.designerLayout?.secondCar?.notes && (
              <Row label="Second car notes">{c.designerLayout.secondCar.notes}</Row>
            )}
            {c.designerLayout?.secondCar?.photoUrl && (
              <Row label="Second photo">
                <ExternalAnchor href={c.designerLayout.secondCar.photoUrl}>Open</ExternalAnchor>
              </Row>
            )}
            {c.designerLayout?.secondCar?.aiArtworkUrl && (
              <Row label="Second AI artwork">
                <ExternalAnchor href={c.designerLayout.secondCar.aiArtworkUrl}>Open</ExternalAnchor>
              </Row>
            )}
          </div>
        )}
        {layout && (
          <div className="grid gap-4 sm:grid-cols-2">
            {PRINT_SIDES.map((side) => {
              const lines = designerSideLines(layout, side, c.artworkSide ?? "front");
              if (lines.length === 0) return null;
              const { previewUrl, logo } = layout[side] ?? {};
              return (
                <div key={side} className="flex flex-col gap-2 border border-border p-3 font-body text-sm">
                  <p className="font-sub text-xs font-bold uppercase tracking-widest text-white">{side}</p>
                  {previewUrl && (
                    <a href={previewUrl} target="_blank" rel="noreferrer" className="relative block aspect-square bg-carbon">
                      <Image
                        src={previewUrl}
                        alt={`Customer's ${side} layout`}
                        fill
                        sizes="(min-width: 640px) 320px, 100vw"
                        className="object-contain"
                      />
                    </a>
                  )}
                  {lines.map((line, index) => (
                    <Row key={index} label={line.label}>{line.value}</Row>
                  ))}
                  {logo?.url && (
                    <Row label="Logo file">
                      <ExternalAnchor href={logo.url}>Open</ExternalAnchor>
                    </Row>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {files.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {files.map((file) => (
              <a
                key={file.href}
                href={file.href}
                target="_blank"
                rel="noreferrer"
                className={buttonClass.ghost}
              >
                <Download className="h-3.5 w-3.5" aria-hidden />
                {file.label}
              </a>
            ))}
          </div>
        ) : (
          <p className="font-body text-xs text-muted">No print files yet.</p>
        )}
        <p className="font-mono text-xs text-muted">
          Printify {item.printifyProductId ?? "?"} / variant {item.printifyVariantId ?? "?"}
        </p>
        {options.length > 1 && (
          <EditItemButton
            orderId={order.id}
            itemId={item.id}
            current={item.printifyVariantId}
            options={options}
          />
        )}
        {(listingId || isListable(order, item)) && (
          <Link
            href={listingId ? `${CORNER_ADMIN_PATH}/${listingId}` : `${CORNER_ADMIN_PATH}/new?item=${item.id}`}
            className={`self-start ${buttonClass.ghost}`}
          >
            {listingId ? "View Customer's Corner listing" : "List in Customer's Corner"}
          </Link>
        )}
      </div>
    </div>
  );
}

export default async function AdminOrderDetailPage({ params: pendingParams, searchParams }: { searchParams: Promise<SearchParams>; params: Promise<{ id: string }> }) {
  const params = await pendingParams;
  const query = buildListHref("", await searchParams, {});
  await requireAdmin();
  if (!isUuid(params.id)) notFound();
  const { data: order, error } = await getOrderForAdmin(params.id);
  if (error) {
    return (
      <AdminPage title="Order">
        <AdminError message={error} />
      </AdminPage>
    );
  }
  if (!order) notFound();

  const items = order.items ?? [];
  const [events, emails, products, refundState, costs, listingIds] = await Promise.all([
    getOrderEvents(order.id),
    getOrderEmails(order.id),
    getProductsByIds(Array.from(new Set(items.map((item) => item.productId)))),
    loadRefundState(order),
    getOrderCosts(order.id),
    listingIdsForItems(items.map((item) => item.id)),
  ]);
  const profit = costs?.paid_at ? orderProfit(costs) : null;
  const emailPreviews = await loadEmailPreviews(order, emails.data ?? []);
  const productsById = new Map((products.data ?? []).map((product) => [product.id, product]));
  const address = order.shippingAddress;
  const refundable = refundState ? refundState.amount - refundState.amountRefunded : null;
  const designerItems: DesignerItemView[] = items
    .filter((item) => item.illustrationMode === "designer")
    .map((item) => {
      const product = productsById.get(item.productId);
      return {
        id: item.id,
        title: itemTitle(item, product),
        productType: product?.type ?? null,
        color: item.color,
        size: item.size,
        artworkSide: item.customization?.artworkSide ?? "front",
        frontArtworkUrl: item.frontArtworkUrl,
        backArtworkUrl: item.backArtworkUrl,
        approvedAt: item.artworkApprovedAt,
        approvedBy: item.artworkApprovedBy,
      };
    });
  const editable = canEditOrder(order);
  const itemOptions = new Map(
    editable
      ? await Promise.all(
          items
            .filter((item) => !isWallArt(productsById.get(item.productId)?.type))
            .map(async (item) => {
              const { data: variants } = await getAdminVariants(item.productId);
              const options = editableVariants(item, variants ?? []).map((variant) => ({
                value: String(variant.printifyVariantId),
                label: [variant.size, variant.color].filter(Boolean).join(" · "),
              }));
              return [item.id, options] as const;
            })
        )
      : []
  );
  const staleBefore = renderTime() - STALE_SENDING_MS;

  return (
    <AdminPage
      title={`Order ${orderRef(order)}`}
      description={
        <span className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={ORDER_STATUS_TONES[order.status] ?? "neutral"}>
            {humanize(order.status)}
          </StatusBadge>
          <StatusBadge tone={order.channel === "web" ? "neutral" : "attention"}>
            {order.channel}
            {order.externalOrderId ? ` #${order.externalOrderId}` : ""}
          </StatusBadge>
          {order.offerParentId && <Link className="underline" href={`/admin/orders/${order.offerParentId}`}>
            {order.offerStage === "artwork" ? "Artwork offer" : "Confirmation offer"} · Original order
          </Link>}
          {(order.combinedShipping || order.hasCombinedShipping) && <StatusBadge tone="attention">Shared shipment</StatusBadge>}
          {order.shippingMethod === "express" && (
            <StatusBadge tone="attention">Express shipping</StatusBadge>
          )}
          <span>{formatDateTime(order.createdAt)}</span>
          <span className="font-mono text-xs">{order.id}<CopyButton value={order.id} label="order ID" /></span>
        </span>
      }
      stickyActions
      actions={
        <>
          <RecordActions path="/admin/orders" label="Orders" id={order.id} query={query} />
          <OrderActions
            orderId={order.id}
            canRetry={canRetryFulfillment(order)}
            canRefund={canRefundOrder(order)}
            canCancel={canCancelOrder(order)}
            canMarkDelivered={canMarkDelivered(order)}
            shippedOn={order.shippedAt?.slice(0, 10) ?? null}
            refundableCents={refundable}
            hasPrintifyOrder={!!order.printifyOrderId}
            printifyCancellable={isPrintifyCancellable(order.printifyStatus)}
            refundsCustomerOnCancel={hasRefundablePayment(order)}
            usesGiftCard={order.giftCardAmount > 0}
          />
        </>
      }
    >
      <div className="flex flex-col gap-10">
        <div className="grid gap-4 md:grid-cols-3">
          <Panel title="Customer">
            <span>{address?.name ?? "No name"}</span>
            {order.customerEmail ? (
              <span><Link
                href={
                  order.customerId
                    ? `/admin/customers/${order.customerId}`
                    : `/admin/customers?q=${encodeURIComponent(order.customerEmail)}`
                }
                className="break-all font-mono text-xs text-muted underline hover:text-white"
              >
                {order.customerEmail}
              </Link><CopyButton value={order.customerEmail} label="email" /></span>
            ) : (
              <span className="text-muted">No email</span>
            )}
            {address?.phone && <span className="font-mono text-xs text-muted">{address.phone}</span>}
            {address ? (
              <address className="mt-2 not-italic text-muted">
                {address.line1}
                {address.line2 && <>, {address.line2}</>}
                <br />
                {[address.city, address.state, address.postalCode].filter(Boolean).join(", ")}
                <br />
                {address.country}
              </address>
            ) : (
              <span className="text-muted">No shipping address</span>
            )}
            {editable && (
              <EditAddressButton orderId={order.id} address={address} countries={SHIPPING_COUNTRIES} />
            )}
            {!editable && order.printifyOrderId && awaitsPrintifyApproval(order) && (
              <span className="mt-2 text-xs text-muted">
                Already at Printify. Change the address, size or colour{" "}
                <ExternalAnchor href={PRINTIFY_ORDERS_URL}>in Printify</ExternalAnchor> before you approve it.
              </span>
            )}
          </Panel>

          <Panel title="Payment">
            <Row label="Order total">{formatCents(order.total)}</Row>
            {order.channel === "web" && (
              <Row label="Shipping">
                {shippingLabel(order.shippingMethod)} · {formatCents(order.amountShipping)}
              </Row>
            )}
            {order.amountDiscount > 0 && (
              <Row label="Discount">
                −{formatCents(order.amountDiscount)}
                {order.discountCode && (
                  <span className="ml-2 font-mono text-xs text-muted">{order.discountCode}</span>
                )}
              </Row>
            )}
            {order.giftCardAmount > 0 && (
              <Row label="Gift card">
                {formatCents(order.giftCardAmount)}
                {order.giftCardRefunded > 0 && (
                  <span className="ml-2 text-xs text-muted">{formatCents(order.giftCardRefunded)} returned</span>
                )}
              </Row>
            )}
            {refundState && (
              <>
                <Row label="Charged">{formatCents(refundState.cardAmount)}</Row>
                <Row label="Refunded">{formatCents(refundState.amountRefunded)}</Row>
              </>
            )}
            {order.paidAt && <Row label="Paid">{formatDateTime(order.paidAt)}</Row>}
            {order.stripePaymentId ? (
              <Row label="Stripe">
                <ExternalAnchor href={stripeDashboardUrl(order.stripePaymentId)}>
                  {order.stripePaymentId.slice(0, 14)}…
                </ExternalAnchor>
              </Row>
            ) : (
              <Row label="Stripe">{order.channel !== "web" ? "Not a Stripe order" : order.paidAt ? "Nothing charged" : "Not paid"}</Row>
            )}
            {hasRefundablePayment(order) && !refundState && (
              <span className="text-xs text-redline">Couldn&apos;t load what can be refunded.</span>
            )}
            {profit && (
              <div className="mt-2 flex flex-col gap-1.5 border-t border-border pt-3">
                <Row label="Revenue">{formatCents(profit.revenue)}</Row>
                <Row label={order.channel === "etsy" ? "Etsy fees" : "Stripe fee"}>−{formatCents(profit.fees)}</Row>
                <Row label="Printify products">−{formatCents(profit.productCost)}</Row>
                <Row label="Printify shipping">−{formatCents(profit.shippingCost)}</Row>
                {profit.commission > 0 && (
                  <Row label="Commission">−{formatCents(profit.commission)}</Row>
                )}
                <Row label="Profit">
                  <strong>{profit.known ? formatCents(profit.profit) : "Not known yet"}</strong>
                </Row>
                {!profit.complete && (
                  <span className="text-xs text-muted">
                    Not final. Exact costs are collected every 6 hours.
                  </span>
                )}
                {(order.combinedShipping || order.hasCombinedShipping) && (
                  <span className="text-xs text-muted">
                    Shared shipment: the Printify cost of both orders is on the original order.
                  </span>
                )}
              </div>
            )}
          </Panel>

          <Panel title="Fulfilment">
            <Row label="Printify order">
              {order.printifyOrderId ? (
                <span className="font-mono text-xs">{order.printifyOrderId}</span>
              ) : (
                "Not submitted"
              )}
            </Row>
            {order.printifyStatus && (
              <Row label="Printify status">{humanize(order.printifyStatus)}</Row>
            )}
            {order.printifyOrderId && (
              <Row label="Dashboard">
                <ExternalAnchor href={PRINTIFY_ORDERS_URL}>
                  {awaitsPrintifyApproval(order) ? "On hold · approve in Printify" : "Printify orders"}
                </ExternalAnchor>
              </Row>
            )}
            {order.shipments.length > 0
              ? order.shipments.map((shipment) => (
                  <Row key={shipment.trackingNumber} label={shipment.carrier}>
                    {shipment.trackingUrl ? (
                      <ExternalAnchor href={shipment.trackingUrl}>{shipment.trackingNumber}</ExternalAnchor>
                    ) : (
                      shipment.trackingNumber
                    )}
                    <CopyButton value={shipment.trackingNumber} label="tracking number" />
                    {shipment.deliveredAt && " · delivered"}
                  </Row>
                ))
              : order.trackingNumber && (
                  <Row label={order.trackingCarrier ?? "Tracking"}>
                    {order.trackingUrl ? (
                      <ExternalAnchor href={order.trackingUrl}>{order.trackingNumber}</ExternalAnchor>
                    ) : (
                      order.trackingNumber
                    )}
                    <CopyButton value={order.trackingNumber} label="tracking number" />
                  </Row>
                )}
            {order.shippedAt && <Row label="Shipped">{formatDateTime(order.shippedAt)}</Row>}
            {order.deliveredAt && <Row label="Delivered">{formatDateTime(order.deliveredAt)}</Row>}
            {isPrintifyDryRun() && (
              <span className="mt-1 text-xs text-yellow-400">PRINTIFY_DRY_RUN is on here.</span>
            )}
          </Panel>
        </div>

        <Section title={`Items (${items.length})`}>
          {products.error && <AdminError message={products.error} />}
          <div className="flex flex-col gap-4">
            {items.map((item) => (
              <ItemCard
                key={item.id}
                order={order}
                item={item}
                product={productsById.get(item.productId)}
                options={itemOptions.get(item.id) ?? []}
                listingId={listingIds.get(item.id)}
              />
            ))}
          </div>
        </Section>

        {designerItems.length > 0 && (
          <Section
            title="Designer artwork"
            description={
              order.status === "awaiting_artwork"
                ? "Upload the designer's print-ready PNGs, check them on the garment, then approve to send the order to Printify."
                : "Artwork can only change while the order is awaiting artwork."
            }
          >
            <DesignerArtworkPanel
              orderId={order.id}
              items={designerItems}
              editable={order.status === "awaiting_artwork"}
            />
          </Section>
        )}

        <div className="grid gap-10 lg:grid-cols-[2fr_1fr]">
          <Section title="Timeline">
            <div className="mb-6">
              <OrderNoteForm orderId={order.id} />
            </div>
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
                      <StatusBadge tone={eventTone(event.type)}>{humanize(event.type)}</StatusBadge>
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
                <li className="font-body text-sm text-muted">No events yet.</li>
              )}
            </ol>
          </Section>

          <Section title="Customer emails">
            {emails.error && <AdminError message={emails.error} />}
            {emails.data?.length === 0 && (
              <p className="font-body text-sm text-muted">
                {order.channel === "web" ? "No emails sent yet." : "Emails are not sent for this channel."}
              </p>
            )}
            <ul className="flex flex-col gap-3">
              {(emails.data ?? []).map((email) => {
                const resendable =
                  email.status === "failed" ||
                  (email.status === "sending" && Date.parse(email.updatedAt) < staleBefore);
                const preview = emailPreviews.get(email.type);
                return (
                  <li key={email.id} className="flex flex-col gap-1 border border-border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-sub text-xs font-bold uppercase tracking-widest text-white">
                        {humanize(email.type)}
                      </span>
                      <StatusBadge
                        tone={
                          email.status === "sent"
                            ? "success"
                            : email.status === "failed"
                              ? "danger"
                              : "warning"
                        }
                      >
                        {email.status}
                      </StatusBadge>
                    </div>
                    <span className="break-all font-mono text-xs text-muted">{email.recipient}</span>
                    <span className="font-body text-xs text-muted">
                      {email.sentAt ? `Sent ${formatDateTime(email.sentAt)}` : `Updated ${formatDateTime(email.updatedAt)}`}
                      {email.attempts > 1 ? ` · ${email.attempts} attempts` : ""}
                    </span>
                    {email.error && (
                      <span className="break-words font-body text-xs text-redline">{email.error}</span>
                    )}
                    {resendable && (
                      <div className="mt-1">
                        <ResendEmailButton orderId={order.id} type={email.type as OrderEmailType} />
                      </div>
                    )}
                    {preview && (
                      <div className="mt-2">
                        <EmailPreviewThumbnail
                          label={humanize(email.type)}
                          subject={preview.subject}
                          html={preview.html}
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </Section>
        </div>
      </div>
    </AdminPage>
  );
}
