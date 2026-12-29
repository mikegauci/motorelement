'use client'

import { useEffect, useState } from 'react'
import { parseCarTags, type CarTags } from '@/lib/shop/recommendations'

const requests = new Map<string, Promise<CarTags | null>>()

function fetchCarTags(generatedCarImageId: string) {
  const existing = requests.get(generatedCarImageId)
  if (existing) return existing
  const request = fetch('/api/recommendations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ generatedCarImageId }),
  })
    .then((res) => (res.ok ? res.json() : null))
    .then((json) => parseCarTags(json?.tags))
    .catch(() => null)
  requests.set(generatedCarImageId, request)
  return request
}

export function useCarTags(generatedCarImageId: string | null) {
  const [result, setResult] = useState<{ id: string; tags: CarTags | null } | null>(null)

  useEffect(() => {
    if (!generatedCarImageId) return
    let active = true
    fetchCarTags(generatedCarImageId).then((next) => {
      if (active) setResult({ id: generatedCarImageId, tags: next })
    })
    return () => {
      active = false
    }
  }, [generatedCarImageId])

  return result?.id === generatedCarImageId ? result.tags : null
}
