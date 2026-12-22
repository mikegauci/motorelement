import type { OrderItem, OrderStatus } from '@/types/order'

export const DOWNLOAD_ARTWORK_PRICE_CENTS = 999
export const DOWNLOAD_ARTWORK_LABEL = 'Digital Artwork Download'

export const PRIVATE_DOWNLOADS_BUCKET = 'downloads'

export const PAID_ORDER_STATUSES: OrderStatus[] = [
  'paid',
  'awaiting_artwork',
  'in_production',
  'shipped',
  'delivered',
  'fulfillment_failed',
]

export type DownloadFileKind = 'full' | 'car' | 'second-car'

export const DOWNLOAD_FILE_KINDS: DownloadFileKind[] = ['full', 'car', 'second-car']

const PRIVATE_DOWNLOAD_REF =
  /^downloads\/pending\/\d{4}-\d{2}-\d{2}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.png$/

export function isPrivateDownloadRef(value: unknown): value is string {
  return typeof value === 'string' && PRIVATE_DOWNLOAD_REF.test(value)
}

export function formatDownloadArtworkPrice() {
  return `$${(DOWNLOAD_ARTWORK_PRICE_CENTS / 100).toFixed(2)}`
}

export function downloadArtworkFeeCents(
  items: { downloadArtwork?: boolean }[]
): number {
  return (
    items.filter((item) => item.downloadArtwork).length *
    DOWNLOAD_ARTWORK_PRICE_CENTS
  )
}

export function downloadFileSource(
  item: Pick<OrderItem, 'customization'>,
  kind: DownloadFileKind
): string | undefined {
  const c = item.customization ?? {}
  if (kind === 'full') return c.downloadFullUrl
  return kind === 'second-car' ? c.downloadSecondCarUrl : c.downloadCarOnlyUrl
}

export function orderItemDownloadLinks(
  item: Pick<OrderItem, 'id' | 'downloadArtwork' | 'customization'>,
  sessionId: string | null | undefined,
  baseUrl = ''
): Array<{ label: string; url: string }> {
  if (!item.downloadArtwork || !sessionId) return []
  const query = `?session_id=${encodeURIComponent(sessionId)}`
  const files: Array<{ kind: DownloadFileKind; label: string }> = [
    { kind: 'full', label: 'Full design' },
    { kind: 'car', label: item.customization?.downloadSecondCarUrl ? 'Back car only' : 'Car only' },
    { kind: 'second-car', label: 'Front car only' },
  ]
  return files
    .filter((file) => downloadFileSource(item, file.kind))
    .map((file) => ({
      label: file.label,
      url: `${baseUrl}/api/downloads/${item.id}/${file.kind}${query}`,
    }))
}
