import { Resend } from 'resend'
import { captureServerError } from '@/lib/observability/server'

export function getResend() {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) {
    throw new Error('RESEND_API_KEY is not set')
  }
  return new Resend(apiKey)
}

export async function reportEmailFailure(kind: string, error: unknown) {
  const cause =
    error && typeof error === 'object' && 'message' in error && !(error instanceof Error)
      ? new Error(String((error as { message: unknown }).message))
      : error
  await captureServerError(cause, 'resend', { kind })
}
