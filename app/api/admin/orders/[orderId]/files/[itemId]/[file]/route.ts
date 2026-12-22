import { NextResponse } from 'next/server'
import { requireAdminApi } from '@/lib/auth/admin'
import { isUuid } from '@/lib/admin/list'
import { signDownload, storedDownloadObject } from '@/lib/downloads/privateDownloads'
import { DOWNLOAD_FILE_KINDS, downloadFileSource, type DownloadFileKind } from '@/lib/shop/downloadArtwork'
import { getOrderById } from '@/lib/supabase/queries/orders'

export const runtime = 'nodejs'


export async function GET(
  _request: Request,
  { params: pendingParams }: { params: Promise<{ orderId: string; itemId: string; file: string }> }
) {
  const params = await pendingParams;
  const auth = await requireAdminApi()
  if (auth.response) return auth.response

  const kind = params.file as DownloadFileKind
  if (!isUuid(params.orderId) || !isUuid(params.itemId) || !DOWNLOAD_FILE_KINDS.includes(kind)) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  const { data: order } = await getOrderById(params.orderId)
  const item = order?.items?.find((entry) => entry.id === params.itemId)
  const object = item ? storedDownloadObject(downloadFileSource(item, kind)) : null
  if (!object) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const filename = `order-${params.orderId.slice(0, 8)}-${params.itemId.slice(0, 8)}-${kind === 'car' ? 'car-only' : 'full'}.png`
  const url = await signDownload(object, filename)
  if (!url) return NextResponse.json({ error: 'Could not sign download' }, { status: 500 })

  return NextResponse.redirect(url, {
    status: 302,
    headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
  })
}
