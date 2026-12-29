'use client'

import { useCallback, useEffect, useState } from 'react'
import { onGenerationUsed } from '@/lib/generation/quotaEvents'

type Allowance = { limit: number; remaining: number }

type GenerationQuota = {
  tier: 'anonymous' | 'signed_in' | 'admin'
  design: Allowance | null
  edit: Allowance | null
}

export function useGenerationQuota(pollMs?: number) {
  const [quota, setQuota] = useState<GenerationQuota | null>(null)

  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch('/api/generate/quota', { cache: 'no-store', signal })
      if (!res.ok) return
      const next = await res.json()
      if (!signal?.aborted) setQuota(next as GenerationQuota)
    } catch {}
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const sync = () => refresh(controller.signal)
    void sync()
    const unsubscribe = onGenerationUsed(sync)
    return () => {
      controller.abort()
      unsubscribe()
    }
  }, [refresh])

  useEffect(() => {
    if (!pollMs) return
    const id = window.setInterval(refresh, pollMs)
    return () => window.clearInterval(id)
  }, [pollMs, refresh])

  return { quota, refresh }
}
