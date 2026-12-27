import { storedDownloadObject } from '@/lib/downloads/privateDownloads'
import { ARTWORK } from '@/lib/downloads/artwork'
import { siteUrl } from '@/lib/email/layout'
import { sanitizeBriefImageUrl } from '@/lib/email/safeImageUrl'
import type { OrderItem } from '@/types/order'
import type { Product } from '@/types/product'

const FULL_SIZE_FOLDER = /^(prints|text|designer|designs|downloads)\//

export function orderItemPreview(item: Pick<OrderItem, 'customization'>): string | null {
  const url = sanitizeBriefImageUrl(item.customization?.thumbnailUrl)
  const file = storedDownloadObject(url)
  if (!url || (file && (file.bucket === ARTWORK || FULL_SIZE_FOLDER.test(file.path)))) return null
  return url
}

export function orderItemImage(
  item: Pick<OrderItem, 'customization' | 'productId'>,
  products: Pick<Product, 'id' | 'thumbnailUrl'>[] | null
): string | null {
  return orderItemPreview(item) ?? products?.find(({ id }) => id === item.productId)?.thumbnailUrl ?? null
}

export function emailImageUrl(image: string | null): string | null {
  return image && new URL(image, siteUrl()).href
}
