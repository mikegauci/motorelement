import { recordRateLimitHit } from '@/lib/api/rateLimit'
import { sendAdminAlert } from '@/lib/email/sendAdminAlert'
import { getServiceClient } from '@/lib/supabase/storage'

const BILLING_PAGE = 'fal.ai/dashboard/billing'
const ALERT_KEY = 'fal-balance-alert'
const DAY_SEC = 24 * 60 * 60
const MAX_REASON_LENGTH = 300

const RETRY_MESSAGE = 'Could not generate the image. Please try again.'
const UNAVAILABLE_MESSAGE = "We can't create artwork right now. Please try again later."

type ProviderFailure = { status: number; error: string; reason: string; outOfBalance: boolean }

function detailText(detail: unknown): string {
  if (typeof detail === 'string') return detail
  if (!Array.isArray(detail)) return ''
  return detail
    .map((entry) => (entry as { msg?: unknown } | null)?.msg)
    .filter((msg): msg is string => typeof msg === 'string')
    .join('; ')
}

export function failureReason(error: unknown): string {
  const { body, status, message } = (error ?? {}) as { body?: { detail?: unknown }; status?: unknown; message?: unknown }
  const text =
    detailText(body?.detail) ||
    (typeof message === 'string' && message) ||
    (typeof error === 'string' && error) ||
    'Unknown error'
  const code = typeof status === 'number' ? ` (${status})` : ''
  return `${text.slice(0, MAX_REASON_LENGTH)}${code}`
}

export function describeProviderFailure(error: unknown, admin: boolean): ProviderFailure {
  const reason = failureReason(error)
  const outOfBalance = /exhausted balance|insufficient (balance|credit|funds)/i.test(reason)
  if (outOfBalance) {
    return {
      status: 503,
      error: admin ? `The fal.ai balance is empty. Top up at ${BILLING_PAGE}, then try again.` : UNAVAILABLE_MESSAGE,
      reason,
      outOfBalance,
    }
  }
  return { status: 500, error: admin ? `fal.ai error: ${reason}` : RETRY_MESSAGE, reason, outOfBalance }
}

export async function alertEmptyBalance(reason: string): Promise<void> {
  const { ok } = await recordRateLimitHit({ key: ALERT_KEY, limit: 1, windowSec: DAY_SEC })
  if (!ok) return
  const sent = await sendAdminAlert({
    subject: 'fal.ai balance is empty',
    lines: [
      ['Effect', 'Nobody can create artwork on the site until the balance is topped up.'],
      ['Top up at', `https://${BILLING_PAGE}`],
      ['fal.ai said', reason],
    ],
  }).catch(() => false)
  if (!sent) await getServiceClient()?.from('rate_limits').delete().eq('key', ALERT_KEY)
}
