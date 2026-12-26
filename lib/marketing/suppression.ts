import { requireServiceClient } from '@/lib/supabase/storage'
import { getResend, reportEmailFailure } from '@/lib/email/resend'
import { addCustomerEvent, setMarketingConsent } from '@/lib/supabase/queries/customers'

type SuppressionReason = 'unsubscribed' | 'admin' | 'bounced' | 'complained'

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase()
}

export async function customerIdForEmail(email: string): Promise<string | null> {
  const { data, error } = await requireServiceClient()
    .from('customers')
    .select('id')
    .eq('email', normalizeEmail(email))
    .maybeSingle()
  if (error) throw new Error(`customer lookup: ${error.message}`)
  return data?.id ?? null
}

export async function isMarketingSuppressed(rawEmail: string): Promise<string | null> {
  const email = normalizeEmail(rawEmail)
  const supabase = requireServiceClient()
  const [suppression, customer] = await Promise.all([
    supabase.from('marketing_suppressions').select('reason').eq('email', email).maybeSingle(),
    supabase
      .from('customers')
      .select('marketing_consent, marketing_consent_at, anonymised_at')
      .eq('email', email)
      .maybeSingle(),
  ])
  if (suppression.error) throw new Error(`suppression lookup: ${suppression.error.message}`)
  if (customer.error) throw new Error(`customer lookup: ${customer.error.message}`)
  if (suppression.data) return suppression.data.reason
  if (customer.data?.anonymised_at) return 'anonymised'
  if (customer.data && !customer.data.marketing_consent && customer.data.marketing_consent_at) {
    return 'consent_withdrawn'
  }
  return null
}

export async function isUndeliverable(email: string) {
  const reason = await isMarketingSuppressed(email)
  return reason !== null && ['bounced', 'complained', 'anonymised'].includes(reason)
}

async function unsubscribeResendContact(email: string) {
  try {
    const { error } = await getResend().contacts.update({ email, unsubscribed: true })
    if (error && !/not found/i.test(error.message)) {
      console.error('[marketing] resend unsubscribe failed', error.message)
      await reportEmailFailure('contact_unsubscribe', error)
    }
  } catch (err) {
    console.error('[marketing] resend unsubscribe failed', err instanceof Error ? err.message : err)
    await reportEmailFailure('contact_unsubscribe', err)
  }
}

export async function cancelScheduledMarketing(email: string, reason: string) {
  const supabase = requireServiceClient()
  const { error } = await supabase
    .from('marketing_emails')
    .update({ status: 'cancelled', skip_reason: reason, updated_at: new Date().toISOString() })
    .eq('email', normalizeEmail(email))
    .in('status', ['scheduled', 'failed'])
  if (error) console.error('[marketing] cancel scheduled failed', error.message)
}

export async function suppressMarketing(
  rawEmail: string,
  { reason = 'unsubscribed', source }: { reason?: SuppressionReason; source: string }
): Promise<{ error: string | null }> {
  const email = normalizeEmail(rawEmail)
  const supabase = requireServiceClient()
  const { error } = await supabase
    .from('marketing_suppressions')
    .upsert({ email, reason, source }, { onConflict: 'email', ignoreDuplicates: true })
  if (error) return { error: error.message }

  await cancelScheduledMarketing(email, reason)

  const customerId = await customerIdForEmail(email)
  if (customerId) {
    const { data } = await setMarketingConsent(customerId, false, 'newsletter')
    await addCustomerEvent({
      customerId,
      type: data?.changed ? 'consent_revoked' : 'marketing_unsubscribed',
      message: 'Unsubscribed from marketing emails',
      data: { source, reason },
    })
  }

  await unsubscribeResendContact(email)
  return { error: null }
}

export async function liftMarketingSuppression(rawEmail: string, source: string) {
  const email = normalizeEmail(rawEmail)
  const supabase = requireServiceClient()
  const { data, error } = await supabase
    .from('marketing_suppressions')
    .delete()
    .eq('email', email)
    .eq('reason', 'unsubscribed')
    .select('email')
  if (error) {
    console.error('[marketing] lift suppression failed', error.message)
    return
  }
  if ((data?.length ?? 0) > 0) {
    console.log('[marketing] suppression lifted after explicit opt-in', source)
  }
}
