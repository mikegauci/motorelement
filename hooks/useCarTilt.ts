'use client'

import { useState } from 'react'
import type { TiltControls } from '@/components/shop/customizer/gestures'
import { clampCarRotation } from '@/lib/shop/carRotation'
import { useCarTags } from './useCarTags'

export function useCarTilt(generationId: string | null) {
  const [rotation, setRotation] = useState<number | null>(null)
  const tags = useCarTags(generationId)
  const suggested = tags ? (tags.levelRotation ?? 0) : null
  if (rotation === null && suggested !== null) setRotation(suggested)

  const controls: TiltControls = {
    degrees: rotation ?? 0,
    autoDegrees: suggested ?? 0,
    set: (degrees) => setRotation(clampCarRotation(degrees)),
  }

  return {
    rotation,
    controls,
    restore: (value: unknown) => setRotation(typeof value === 'number' ? clampCarRotation(value) : null),
    reset: () => setRotation(null),
  }
}
