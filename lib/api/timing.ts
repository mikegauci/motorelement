import { createHash, randomInt } from 'node:crypto'

export async function padResponseTime(startedAt: number, minMs: number, jitterMs = 150) {
  const target = minMs + randomInt(0, jitterMs + 1)
  const elapsed = Date.now() - startedAt
  if (elapsed < target) {
    await new Promise((resolve) => setTimeout(resolve, target - elapsed))
  }
}

export function emailRateKey(scope: string, email: string) {
  const digest = createHash('sha256').update(email.trim().toLowerCase()).digest('hex').slice(0, 32)
  return `${scope}:email:${digest}`
}
