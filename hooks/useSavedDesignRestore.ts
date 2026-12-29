'use client'

import { useHydrated } from "@/hooks/useHydrated";
import { useLayoutEffect, useEffect, useRef, useState } from 'react'
import {
  SESSION_KEY,
  PENDING_GENERATION_KEY,
  PENDING_SECOND_GENERATION_KEY,
  PENDING_BACKGROUND_KEY,
} from '@/components/shop/customizer/constants'
import { fetchUrlAsDataUrl } from '@/components/shop/customizer/helpers'

type SavedDesignPhase = 'idle' | 'applying' | 'restored' | 'expired' | 'invalid'

interface SavedDesignResponse {
  snapshot: Record<string, unknown>
  colorTitle: string | null
  sizeTitle: string | null
}

const DESIGN_PARAM = 'design'

function clearDesignParam() {
  const url = new URL(window.location.href)
  url.searchParams.delete(DESIGN_PARAM)
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
}

async function photoDataUrl(photo: unknown) {
  if (typeof photo !== 'string') return null
  if (photo.startsWith('data:')) return photo
  return fetchUrlAsDataUrl(photo).catch(() => null)
}

async function withPhotoDataUrl(snapshot: Record<string, unknown>) {
  const secondCar = snapshot.secondCar && typeof snapshot.secondCar === 'object'
    ? (snapshot.secondCar as Record<string, unknown>)
    : null
  const [photo, secondPhoto] = await Promise.all([
    photoDataUrl(snapshot.carImageDataUrl),
    photoDataUrl(secondCar?.photo),
  ])
  return {
    ...snapshot,
    carImageDataUrl: photo,
    carImagePreview: photo,
    ...(secondCar ? { secondCar: { ...secondCar, photo: secondPhoto } } : {}),
  }
}

export function useSavedDesignRestore({
  slug,
  enabled,
  onOptions,
}: {
  slug: string
  enabled: boolean
  onOptions: (titles: string[]) => void
}) {
  const hydrated = useHydrated()
  const token = hydrated && enabled ? new URLSearchParams(window.location.search).get(DESIGN_PARAM) : null
  const [phase, setPhase] = useState<SavedDesignPhase>('idle')
  const onOptionsRef = useRef(onOptions)
  useLayoutEffect(() => { onOptionsRef.current = onOptions })

  useEffect(() => {
    if (!token) return
    let cancelled = false
    ;(async () => {
      try {
        const res = await fetch(
          `/api/designs/${encodeURIComponent(token)}?slug=${encodeURIComponent(slug)}`,
          { cache: 'no-store' }
        )
        if (!res.ok) {
          if (!cancelled) setPhase(res.status === 410 ? 'expired' : 'invalid')
          return
        }
        const design = (await res.json()) as SavedDesignResponse
        const snapshot = await withPhotoDataUrl(design.snapshot)
        if (cancelled) return
        sessionStorage.removeItem(PENDING_GENERATION_KEY)
        sessionStorage.removeItem(PENDING_SECOND_GENERATION_KEY)
        sessionStorage.removeItem(PENDING_BACKGROUND_KEY)
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(snapshot))
        onOptionsRef.current([design.colorTitle, design.sizeTitle].filter((t): t is string => !!t))
        setPhase('restored')
      } catch {
        if (!cancelled) setPhase('invalid')
      } finally {
        if (!cancelled) clearDesignParam()
      }
    })()
    return () => {
      cancelled = true
    }
  }, [token, slug])

  return token ? 'applying' : phase
}
