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

