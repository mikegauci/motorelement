import type { OrderItem } from '@/types/order'

export const DOWNLOAD_ARTWORK_PRICE_CENTS = 999
export const DOWNLOAD_ARTWORK_LABEL = 'Digital Artwork Download'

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

function withDownloadName(url: string, filename: string) {
  const separator = url.includes('?') ? '&' : '?'
  return `${url}${separator}download=${encodeURIComponent(filename)}`
}

export function orderItemDownloadLinks(
  item: Pick<OrderItem, 'downloadArtwork' | 'customization'>,
  index: number
): Array<{ label: string; url: string }> {
  if (!item.downloadArtwork) return []
  const c = item.customization ?? {}
  const prefix = `motor-element-${index + 1}`
  return [
    c.downloadFullUrl && { label: 'Full design', url: withDownloadName(c.downloadFullUrl, `${prefix}-full.png`) },
    c.downloadCarOnlyUrl && { label: 'Car only', url: withDownloadName(c.downloadCarOnlyUrl, `${prefix}-car.png`) },
    c.downloadTextUrl && { label: 'Text layer', url: withDownloadName(c.downloadTextUrl, `${prefix}-text.png`) },
  ].filter((link): link is { label: string; url: string } => Boolean(link))
}
