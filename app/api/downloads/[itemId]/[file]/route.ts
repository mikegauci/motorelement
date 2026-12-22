import { enforceRateLimits, ipRule } from '@/lib/api/rateLimit'
import { signDownload, storedDownloadObject } from '@/lib/downloads/privateDownloads'
import {
  DOWNLOAD_FILE_KINDS,
  downloadFileSource,
  PAID_ORDER_STATUSES,
  type DownloadFileKind,
} from '@/lib/shop/downloadArtwork'
import { getOrderByStripeSessionId } from '@/lib/supabase/queries/orders'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const SESSION_ID_PATTERN = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const NO_STORE = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }

function unavailable(status: number, message: string) {
  return new Response(message, {
    status,
    headers: { ...NO_STORE, 'Content-Type': 'text/plain; charset=utf-8' },
  })
}

export async function GET(
  request: Request,
  { params: pendingParams }: { params: Promise<{ itemId: string; file: string }> }
) {
  const params = await pendingParams;
  const sessionId = new URL(request.url).searchParams.get('session_id') ?? ''
  const kind = params.file as DownloadFileKind
  if (
    !SESSION_ID_PATTERN.test(sessionId) ||
    !UUID_PATTERN.test(params.itemId) ||
    !DOWNLOAD_FILE_KINDS.includes(kind)
  ) {
    return unavailable(404, 'Download not found.')
  }

  const limited = await enforceRateLimits([
    ipRule(request, 'download', 60, 10 * 60, 'Too many downloads. Please wait a few minutes and try again.'),
  ])
  if (limited) return limited

  const { data: order, error } = await getOrderByStripeSessionId(sessionId)
  if (error) return unavailable(503, 'Downloads are temporarily unavailable. Please try again shortly.')
  if (!order) return unavailable(404, 'Download not found.')
  if (!PAID_ORDER_STATUSES.includes(order.status)) {
    return unavailable(403, 'Downloads are only available for paid orders.')
  }

  const items = order.items ?? []
  const index = items.findIndex((item) => item.id === params.itemId)
  const item = index >= 0 ? items[index] : null
  if (!item || !item.downloadArtwork) return unavailable(404, 'Download not found.')

  const object = storedDownloadObject(downloadFileSource(item, kind))
  if (!object) return unavailable(404, 'Download not found.')

  const filename = `motor-element-${order.id.slice(0, 8)}-${index + 1}-${kind}.png`
  const signedUrl = await signDownload(object, filename)
  if (!signedUrl) return unavailable(503, 'Downloads are temporarily unavailable. Please try again shortly.')

  return new Response(null, { status: 302, headers: { ...NO_STORE, Location: signedUrl } })
}
