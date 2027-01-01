'use client'

import { useMemo, useState } from 'react'
import type { Revision } from '@/components/shop/customizer/types'
import { CORNER_OPTIONS, PENDING_SECOND_GENERATION_KEY } from '@/components/shop/customizer/constants'
import {
  CHEST_SIZE_RANGE,
  DEFAULT_CHEST_CORNER,
  clampChestSizePct,
  type ChestCorner,
} from '@/components/shop/customizer/chestLayer'
import { transparentRevision, useCarGeneration } from './useCarGeneration'
import { useCarTilt } from './useCarTilt'
import { clearPending } from './useGenerationJob'

export interface SecondCarSnapshot {
  enabled: boolean
  firstOnChest: boolean
  chestCorner: ChestCorner
  chestSizePct: number
  sameAsFirst: boolean
  photo: string | null
  notes: string
  locked: boolean
  composedNotes: string
  tweakNotes: string
  revisions: Revision[]
  viewIndex: number
  carRotation?: number | null
}

export function useSecondCar(firstCarUrl: string | null, placeholderUrl: string | null) {
  const [firstOnChest, setFirstOnChest] = useState(true)
  const [chestCorner, setChestCorner] = useState<ChestCorner>(DEFAULT_CHEST_CORNER)
  const [chestSizePct, setChestSizePctRaw] = useState(CHEST_SIZE_RANGE.initial)
  const [sameAsFirst, setSameAsFirst] = useState(false)
  const [photo, setPhoto] = useState<string | null>(null)
  const [notes, setNotes] = useState('')
  const [locked, setLocked] = useState(false)
  const [composedNotes, setComposedNotes] = useState('')
  const [tweakNotes, setTweakNotes] = useState('')

  const gen = useCarGeneration(
    {
      carImageDataUrl: photo,
      customerNotes: notes,
      vehicleLocked: locked,
      setVehicleLocked: setLocked,
      composedPromptNotes: composedNotes,
      setComposedPromptNotes: setComposedNotes,
      tweakNotes,
      setTweakNotes,
    },
    PENDING_SECOND_GENERATION_KEY,
  )

  const ownRevision = useMemo(
    () => transparentRevision(gen.revisions, gen.viewIndex),
    [gen.revisions, gen.viewIndex],
  )

  const tilt = useCarTilt(placeholderUrl ? null : (ownRevision?.generationId ?? null))

  function replacePhoto(dataUrl: string) {
    clearPending(PENDING_SECOND_GENERATION_KEY)
    gen.resetCarGeneration()
    tilt.reset()
    setLocked(false)
    setComposedNotes('')
    setPhoto(dataUrl)
  }

  const drawnUrl = placeholderUrl ? (photo ? placeholderUrl : null) : (ownRevision?.url ?? null)

  function clearCar() {
    clearPending(PENDING_SECOND_GENERATION_KEY)
    gen.resetCarGeneration()
    tilt.reset()
    setSameAsFirst(false)
    setPhoto(null)
    setNotes('')
    setLocked(false)
    setComposedNotes('')
    setTweakNotes('')
  }

  function reset() {
    clearCar()
    setFirstOnChest(true)
    setChestCorner(DEFAULT_CHEST_CORNER)
    setChestSizePctRaw(CHEST_SIZE_RANGE.initial)
  }

  function restore(value: unknown) {
    if (!value || typeof value !== 'object') return
    const s = value as Partial<SecondCarSnapshot>
    setFirstOnChest(s.firstOnChest !== false)
    if (CORNER_OPTIONS.some(({ value }) => value === s.chestCorner)) setChestCorner(s.chestCorner!)
    if (typeof s.chestSizePct === 'number') setChestSizePctRaw(clampChestSizePct(s.chestSizePct))
    setSameAsFirst(s.sameAsFirst === true)
    tilt.restore(s.carRotation)
    if (typeof s.photo === 'string') setPhoto(s.photo)
    if (typeof s.notes === 'string') setNotes(s.notes)
    if (typeof s.composedNotes === 'string') setComposedNotes(s.composedNotes)
    if (typeof s.tweakNotes === 'string') setTweakNotes(s.tweakNotes)
    if (Array.isArray(s.revisions) && s.revisions.length > 0) {
      const max = s.revisions.length - 1
      gen.setRevisions(s.revisions)
      gen.setViewIndex(typeof s.viewIndex === 'number' ? Math.min(Math.max(0, s.viewIndex), max) : max)
      setLocked(true)
      gen.setStatus('done')
    }
  }

  return {
    gen,
    tilt,
    firstOnChest,
    setFirstOnChest,
    chestCorner,
    setChestCorner,
    chestSizePct,
    setChestSizePct: (value: number) => setChestSizePctRaw(clampChestSizePct(value)),
    sameAsFirst,
    setSameAsFirst,
    photo,
    setPhoto,
    replacePhoto,
    notes,
    setNotes,
    locked,
    composedNotes,
    tweakNotes,
    setTweakNotes,
    carUrl: sameAsFirst ? firstCarUrl : drawnUrl,
    ownArtworkUrl: ownRevision?.url ?? null,
    generationId: sameAsFirst ? null : (ownRevision?.generationId ?? null),
    clearCar,
    reset,
    restore,
  }
}

export type SecondCar = ReturnType<typeof useSecondCar>
