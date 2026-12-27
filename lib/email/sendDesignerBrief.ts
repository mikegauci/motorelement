import { getResend, reportEmailFailure } from './resend'
import { orderRef } from '@/lib/orders/orderRef'
import { emailFrom } from './layout'
import { isRealBackgroundUrl } from '@/components/shop/customizer/constants'
import { sanitizeBriefImageUrl } from './safeImageUrl'
import { designerSideLines, PRINT_SIDES, type DesignerLayout } from '@/lib/shop/designerLayout'

export interface DesignerBriefItem {
  productType: string
  productName?: string
  color: string
  customerPhotoUrl: string
  customerNotes?: string
  aiArtworkUrl?: string
  backgroundUrl?: string
  textArtworkUrl?: string
  requestedText?: string
  artworkSide?: 'front' | 'back'
  textPlacement?: 'same' | 'opposite'
  textCorner?: string
  cornerImageUrl?: string
  cornerImageLabel?: string
  cornerImageSide?: 'front' | 'back'
  designerLayout?: DesignerLayout
  includeSourceFiles?: boolean
  designerPriority?: boolean
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function imageBlock(label: string, url: string) {
  return `
    <p><strong>${escapeHtml(label)}</strong></p>
    <p><a href="${escapeHtml(url)}">${escapeHtml(url)}</a></p>
    <p><img src="${escapeHtml(url)}" alt="${escapeHtml(label)}" style="max-width:420px;height:auto;border:1px solid #ddd;" /></p>
  `
}

function noteBlock(label: string, notes: string) {
  return `<p><strong>${escapeHtml(label)}:</strong></p><p>${escapeHtml(notes.trim()).replace(/\n/g, '<br/>')}</p>`
}

function layoutBlocks(layout: DesignerLayout, artworkSide: 'front' | 'back') {
  const parts: string[] = []
  const second = layout.secondCar
  if (second) {
    parts.push('<h3>Second car</h3>')
    const photo = sanitizeBriefImageUrl(second.photoUrl)
    if (photo) parts.push(imageBlock('Second car image', photo))
    if (second.sameCar) parts.push('<p>Same car on both sides.</p>')
    if (second.notes?.trim()) parts.push(noteBlock('Second car notes', second.notes))
    const art = sanitizeBriefImageUrl(second.aiArtworkUrl)
    if (art) parts.push(imageBlock('Generated second car artwork', art))
  }
  for (const side of PRINT_SIDES) {
    const lines = designerSideLines(layout, side, artworkSide)
    if (!lines.length) continue
    parts.push(`<h3>${side === 'front' ? 'Front' : 'Back'}</h3>`)
    for (const { label, value } of lines) {
      parts.push(`<p><strong>${escapeHtml(label)}:</strong> ${escapeHtml(value).replace(/\n/g, ' · ')}</p>`)
    }
    const preview = sanitizeBriefImageUrl(layout[side]?.previewUrl)
    if (preview) parts.push(imageBlock(`${side === 'front' ? 'Front' : 'Back'} layout`, preview))
    const logo = sanitizeBriefImageUrl(layout[side]?.logo?.url)
    if (logo) parts.push(imageBlock('Logo file', logo))
  }
  return parts
}

function buildItemHtml(item: DesignerBriefItem, index: number) {
  const parts: string[] = [
    `<h2>Item ${index + 1}</h2>`,
    `<p><strong>Product:</strong> ${escapeHtml(item.productType)}${item.productName ? ` — ${escapeHtml(item.productName)}` : ''}</p>`,
    `<p><strong>Color:</strong> ${escapeHtml(item.color || '—')}</p>`,
    `<p><strong>Artwork placement:</strong> ${escapeHtml(item.artworkSide === 'back' ? 'Back' : 'Front')}</p>`,
    `<p><strong>Turnaround:</strong> ${escapeHtml(
      item.designerPriority ? 'PRIORITY — under 24 hours' : 'Standard — 1–3 days'
    )}</p>`,
    `<p><strong>Include source files:</strong> ${item.includeSourceFiles ? 'Yes' : 'No'}</p>`,
    imageBlock(item.designerLayout?.secondCar ? 'First car image' : 'Original car image', item.customerPhotoUrl),
  ]

  if (item.aiArtworkUrl) {
    const safeAi = sanitizeBriefImageUrl(item.aiArtworkUrl)
    if (safeAi) parts.push(imageBlock('Generated car artwork', safeAi))
  }
  if (item.customerNotes?.trim()) {
    parts.push(noteBlock('Notes', item.customerNotes))
  }
  const safeBackground = isRealBackgroundUrl(item.backgroundUrl)
    ? sanitizeBriefImageUrl(item.backgroundUrl)
    : undefined
  if (safeBackground) {
    parts.push(imageBlock('Background', safeBackground))
  }
  if (item.designerLayout) {
    parts.push(...layoutBlocks(item.designerLayout, item.artworkSide ?? 'front'))
    return parts.join('\n')
  }
  if (item.requestedText?.trim()) {
    parts.push(
      `<p><strong>Text:</strong> ${escapeHtml(item.requestedText.trim()).replace(/\n/g, ' · ')}</p>`
    )
    parts.push(
      `<p><strong>Text placement:</strong> ${escapeHtml(
        item.textPlacement === 'opposite' ? 'Opposite side' : 'Same side as artwork'
      )}</p>`
    )
  }
  if (item.textCorner?.trim()) {
    parts.push(
      `<p><strong>Text corner:</strong> ${escapeHtml(item.textCorner.trim())}</p>`
    )
  }
  const safeCornerImage = sanitizeBriefImageUrl(item.cornerImageUrl)
  if (safeCornerImage) {
    const cornerLabel = item.cornerImageLabel?.trim()
      ? `Corner image (${item.cornerImageLabel.trim()})`
      : 'Corner image'
    parts.push(imageBlock(cornerLabel, safeCornerImage))
    if (item.cornerImageSide) {
      parts.push(`<p><strong>Corner image side:</strong> ${item.cornerImageSide === 'front' ? 'Front' : 'Back'}</p>`)
    }
  }
  const safeTextArtwork = sanitizeBriefImageUrl(item.textArtworkUrl)
  if (safeTextArtwork) {
    parts.push(imageBlock('Text artwork', safeTextArtwork))
  }

  return parts.join('\n')
}

export async function sendDesignerBrief(
  items: DesignerBriefItem[],
  context: { orderId?: string; orderNumber?: number | null; customerEmail?: string | null } = {}
) {
  const to = process.env.DESIGNER_EMAIL
  const from = emailFrom()

  const safeItems = items.map((item) => {
    const customerPhotoUrl = sanitizeBriefImageUrl(item.customerPhotoUrl)
    if (!customerPhotoUrl) {
      throw new Error('Designer brief requires a valid original car photo URL')
    }
    return {
      ...item,
      customerPhotoUrl,
      aiArtworkUrl: sanitizeBriefImageUrl(item.aiArtworkUrl),
      backgroundUrl: sanitizeBriefImageUrl(item.backgroundUrl),
      cornerImageUrl: sanitizeBriefImageUrl(item.cornerImageUrl),
      textArtworkUrl: sanitizeBriefImageUrl(item.textArtworkUrl),
    }
  })

  console.log('[designer-email] preparing send', {
    to,
    from,
    itemCount: safeItems.length,
    hasApiKey: Boolean(process.env.RESEND_API_KEY),
    subjects: safeItems.map((item) => `${item.productType} / ${item.color}`),
    hasNotes: safeItems.map((item) => Boolean(item.customerNotes?.trim())),
    hasRequestedText: safeItems.map((item) => Boolean(item.requestedText?.trim())),
  })

  if (!to) {
    throw new Error('DESIGNER_EMAIL is not set')
  }
  if (!safeItems.length) {
    throw new Error('No designer items provided')
  }

  const hasPriority = safeItems.some((item) => item.designerPriority)
  const orderSuffix = context.orderId ? ` — order ${orderRef({ id: context.orderId, orderNumber: context.orderNumber })}` : ''
  const subject =
    safeItems.length === 1
      ? `${hasPriority ? 'PRIORITY — ' : ''}Designer illustration brief — ${safeItems[0].productType} (${safeItems[0].color || 'no color'})${orderSuffix}`
      : `${hasPriority ? 'PRIORITY — ' : ''}Designer illustration brief — ${safeItems.length} items${orderSuffix}`

  const orderHeader = context.orderId
    ? `<p><strong>Order:</strong> ${escapeHtml(orderRef({ id: context.orderId, orderNumber: context.orderNumber }))} (${escapeHtml(context.orderId)})${
        context.customerEmail ? ` · <strong>Customer:</strong> ${escapeHtml(context.customerEmail)}` : ''
      }</p><hr style="margin:24px 0;border:none;border-top:1px solid #ddd;" />`
    : ''

  const html = `
    <div style="font-family:Arial,sans-serif;line-height:1.5;color:#111;">
      ${orderHeader}
      ${safeItems.map((item, i) => buildItemHtml(item, i)).join('<hr style="margin:24px 0;border:none;border-top:1px solid #ddd;" />')}
    </div>
  `

  const resend = getResend()
  console.log('[designer-email] calling Resend…', { subject, to, from })

  const { data, error } = await resend.emails.send({
    from,
    to: [to],
    subject,
    html,
  })

  if (error) {
    console.error('[designer-email] Resend error', error)
    await reportEmailFailure('designer_brief', error)
    throw new Error(error.message || 'Failed to send designer brief email')
  }

  console.log('[designer-email] Resend success', {
    id: data?.id ?? null,
    to,
    from,
    subject,
  })

  return data
}
