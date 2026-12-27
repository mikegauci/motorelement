'use client'

import { useEffect, useMemo, useRef } from 'react'
import type { MockupPlacement, PrintZoneCornerImage, TextLayer } from '@/components/shop/customizer/types'
import {
  allowedImageCorner,
  clampAdjust,
  createPrintZoneCornerImage,
  DEFAULT_TEXT_FONT_SIZE_PCT,
} from '@/components/shop/customizer/helpers'
import { BADGE_CORNER_OPTIONS, CORNER_OPTIONS, cornerBadge } from '@/components/shop/customizer/constants'
import {
  ARTWORK_TARGET_ID,
  BACKGROUND_TARGET_ID,
  CAR_TARGET_ID,
  LOGO_TARGET_ID,
  cornerAfterDrag,
  layerIdFromTargetId,
  offsetWithin,
  scaleWithin,
  textTargetId,
  type GestureSession,
  type GestureShape,
  type GestureTarget,
  type MockupGestureController,
} from '@/components/shop/customizer/gestures'
import { useCustomizer, type ArtworkSide } from '@/components/shop/customizer/CustomizerContext'
import type { CompositeGestureGeometry } from '@/hooks/useCompositeCanvas'

const CAR_SCALE_RANGE = { min: 0.7, max: 1.3 }
const BG_SCALE_RANGE = { min: 0.8, max: 1.2 }
const FONT_SIZE_RANGE = { min: 0.03, max: 0.25 }
const LOGO_SIZE_RANGE = { min: 0.05, max: 0.35 }

interface MockupGestureDeps {
  enabled: boolean
  getGeometry: () => CompositeGestureGeometry | null
  artworkSide: ArtworkSide
  textSide: ArtworkSide
  logoSide: ArtworkSide
  carAdjustYPct: number
  setCarAdjustXPct: (v: number) => void
  setCarAdjustYPct: (v: number) => void
  carScale: number
  setCarScale: (v: number) => void
  compositionZoom: number
  bgScale: number
  setBgScale: (v: number) => void
  hasBackground: boolean
  mockupPlacement: MockupPlacement
  setMockupPlacement: (p: MockupPlacement) => void
  defaultArtworkYPct: number
  textLayers: TextLayer[]
  updateTextLayer: (id: string, patch: Partial<TextLayer>) => void
  selectedTextLayerId: string | null
  setSelectedTextLayerId: (id: string | null) => void
  defaultTextYPct: number
  printZoneCornerImage: PrintZoneCornerImage
  updatePrintZoneCornerImage: (patch: Partial<PrintZoneCornerImage>) => void
}

function truncateLabel(text: string, max = 12) {
  const clean = text.trim().replace(/\s+/g, ' ')
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean
}

function editableTextLayers(layers: TextLayer[]) {
  return layers.filter((layer) => layer.visible && layer.text.trim())
}

function hasLogo(image: PrintZoneCornerImage) {
  return image.enabled && !!image.src
}

function buildTargets(deps: MockupGestureDeps, side: ArtworkSide): GestureTarget[] {
  const targets: GestureTarget[] = []
  if (side === deps.artworkSide) {
    targets.push({ id: CAR_TARGET_ID, kind: 'car', label: 'Car', ariaLabel: 'Car', canDrag: true, canScale: true })
    if (deps.hasBackground) {
      targets.push({
        id: BACKGROUND_TARGET_ID,
        kind: 'background',
        label: 'Background',
        ariaLabel: 'Background',
        canDrag: false,
        canScale: true,
      })
    }
    targets.push({
      id: ARTWORK_TARGET_ID,
      kind: 'artwork',
      label: 'Artwork',
      ariaLabel: 'Whole artwork',
      canDrag: true,
      canScale: false,
    })
  }
  if (side === deps.textSide) {
    const layers = editableTextLayers(deps.textLayers)
    layers.forEach((layer, index) => {
      const label = layers.length > 1 ? truncateLabel(layer.text) : 'Text'
      targets.push({
        id: textTargetId(layer.id),
        kind: 'text',
        label,
        ariaLabel: layers.length > 1 ? `Text ${index + 1}: ${layer.text.trim()}` : `Text: ${layer.text.trim()}`,
        canDrag: !layer.printZoneCorner,
        canScale: true,
      })
    })
  }
  if (side === deps.logoSide && hasLogo(deps.printZoneCornerImage)) {
    const isBadge = !!cornerBadge(deps.printZoneCornerImage.presetId)
    targets.push({
      id: LOGO_TARGET_ID,
      kind: 'logo',
      label: isBadge ? 'Badge' : 'Logo',
      ariaLabel: isBadge ? 'Corner badge' : 'Corner logo',
      canDrag: true,
      canScale: true,
    })
  }
  return targets
}

function buildShapes(deps: MockupGestureDeps, side: ArtworkSide): GestureShape[] {
  const geometry = deps.getGeometry()
  if (!geometry) return []
  const ids = new Set(buildTargets(deps, side).map((t) => t.id))
  const shapes: GestureShape[] = []
  if (ids.has(LOGO_TARGET_ID) && geometry.logo) {
    shapes.push({ id: LOGO_TARGET_ID, rect: geometry.logo, frame: 'corners' })
  }
  const texts = [...geometry.texts].reverse()
  for (const text of texts.filter((t) => t.corner)) {
    const id = textTargetId(text.id)
    if (ids.has(id)) shapes.push({ id, rect: text.rect, frame: 'corners' })
  }
  for (const text of texts.filter((t) => !t.corner)) {
    const id = textTargetId(text.id)
    if (ids.has(id)) shapes.push({ id, rect: text.rect, frame: 'overlay' })
  }
  if (ids.has(CAR_TARGET_ID) && geometry.car) {
    shapes.push({ id: CAR_TARGET_ID, rect: geometry.car, frame: 'overlay' })
  }
  if (ids.has(BACKGROUND_TARGET_ID) && geometry.background) {
    shapes.push({ id: BACKGROUND_TARGET_ID, rect: geometry.background, frame: 'overlay' })
  }
  if (ids.has(ARTWORK_TARGET_ID)) {
    shapes.push({ id: ARTWORK_TARGET_ID, rect: { x: 0, y: 0, w: 1, h: 1 }, frame: 'overlay' })
  }
  return shapes
}

function beginSession(deps: () => MockupGestureDeps, id: string): GestureSession | null {
  const start = deps()
  if (id === CAR_TARGET_ID) {
    const heightRatio = start.getGeometry()?.heightRatio ?? 1
    const zoom = start.compositionZoom || 1
    return {
      drag: (delta) => start.setCarAdjustYPct(clampAdjust(start.carAdjustYPct + (delta.art * heightRatio) / zoom)),
      scale: (factor) => start.setCarScale(scaleWithin(start.carScale, factor, CAR_SCALE_RANGE.min, CAR_SCALE_RANGE.max)),
    }
  }
  if (id === BACKGROUND_TARGET_ID) {
    return {
      drag: () => {},
      scale: (factor) => start.setBgScale(scaleWithin(start.bgScale, factor, BG_SCALE_RANGE.min, BG_SCALE_RANGE.max)),
    }
  }
  if (id === ARTWORK_TARGET_ID) {
    const startYPct = start.mockupPlacement.yPct
    return {
      drag: (delta) => {
        const current = deps().mockupPlacement
        start.setMockupPlacement({ ...current, yPct: offsetWithin(startYPct, delta.zone, 0, 1) })
      },
      scale: () => {},
    }
  }
  if (id === LOGO_TARGET_ID) {
    const { sizePct: startSize, corner: startCorner } = start.printZoneCornerImage
    return {
      drag: (delta) => {
        const corner = allowedImageCorner(
          cornerAfterDrag(startCorner, delta.zoneX, delta.zone),
          start.printZoneCornerImage.presetId,
        )
        if (corner !== deps().printZoneCornerImage.corner) start.updatePrintZoneCornerImage({ corner })
      },
      scale: (factor) =>
        start.updatePrintZoneCornerImage({
          sizePct: scaleWithin(startSize, factor, LOGO_SIZE_RANGE.min, LOGO_SIZE_RANGE.max),
        }),
    }
  }
  const layerId = layerIdFromTargetId(id)
  const layer = layerId ? start.textLayers.find((l) => l.id === layerId) : null
  if (!layer) return null
  const rect = start.getGeometry()?.texts.find((t) => t.id === layer.id)?.rect
  const travel = Math.max(0.05, 1 - (rect?.h ?? 0))
  return {
    drag: (delta) => {
      if (layer.printZoneCorner) return
      start.updateTextLayer(layer.id, { yPct: offsetWithin(layer.yPct, delta.art / travel, 0, 1) })
    },
    scale: (factor) =>
      start.updateTextLayer(layer.id, {
        fontSizePct: scaleWithin(layer.fontSizePct, factor, FONT_SIZE_RANGE.min, FONT_SIZE_RANGE.max),
      }),
  }
}

function resetTarget(deps: MockupGestureDeps, id: string) {
  if (id === CAR_TARGET_ID) {
    deps.setCarAdjustXPct(0)
    deps.setCarAdjustYPct(0)
    deps.setCarScale(1)
    return
  }
  if (id === BACKGROUND_TARGET_ID) {
    deps.setBgScale(1)
    return
  }
  if (id === ARTWORK_TARGET_ID) {
    deps.setMockupPlacement({ ...deps.mockupPlacement, yPct: deps.defaultArtworkYPct })
    return
  }
  if (id === LOGO_TARGET_ID) {
    const defaults = createPrintZoneCornerImage()
    deps.updatePrintZoneCornerImage({
      corner: defaults.corner,
      sizePct: cornerBadge(deps.printZoneCornerImage.presetId)?.sizePct ?? defaults.sizePct,
    })
    return
  }
  const layerId = layerIdFromTargetId(id)
  const layer = layerId ? deps.textLayers.find((l) => l.id === layerId) : null
  if (!layer) return
  deps.updateTextLayer(layer.id, layer.printZoneCorner
    ? { fontSizePct: DEFAULT_TEXT_FONT_SIZE_PCT }
    : { fontSizePct: DEFAULT_TEXT_FONT_SIZE_PCT, yPct: deps.defaultTextYPct })
}

export function useMockupGestureController(deps: MockupGestureDeps) {
  const { setMockupGestures, gestureTargetId, setGestureTargetId } = useCustomizer()
  const depsRef = useRef(deps)
  depsRef.current = deps

  const targetsKey = [deps.artworkSide, deps.textSide, deps.logoSide]
    .flatMap((side) => buildTargets(deps, side).map((t) => `${side}:${t.id}:${t.label}:${t.canDrag}`))
    .join('|')

  const { corner: logoCorner, presetId: logoPresetId } = deps.printZoneCornerImage
  const logoIsBadge = !!cornerBadge(logoPresetId)

  const controller = useMemo<MockupGestureController>(() => {
    return {
      targets: (side) => buildTargets(depsRef.current, side),
      shapes: (side) => buildShapes(depsRef.current, side),
      begin: (id) => beginSession(() => depsRef.current, id),
      reset: (id) => resetTarget(depsRef.current, id),
      select: (id) => {
        setGestureTargetId(id)
        const layerId = layerIdFromTargetId(id)
        if (layerId) depsRef.current.setSelectedTextLayerId(layerId)
      },
      logoCorner,
      logoCorners: logoIsBadge ? BADGE_CORNER_OPTIONS : CORNER_OPTIONS,
      moveLogo: (corner) => depsRef.current.updatePrintZoneCornerImage({ corner }),
      resizeLogo: (step) => {
        const current = depsRef.current.printZoneCornerImage.sizePct
        depsRef.current.updatePrintZoneCornerImage({
          sizePct: offsetWithin(current, step, LOGO_SIZE_RANGE.min, LOGO_SIZE_RANGE.max),
        })
      },
    }
  }, [targetsKey, logoCorner, logoIsBadge, setGestureTargetId])

  useEffect(() => {
    setMockupGestures(deps.enabled ? controller : null)
  }, [deps.enabled, controller, setMockupGestures])

  useEffect(() => () => setMockupGestures(null), [setMockupGestures])

  useEffect(() => {
    if (!layerIdFromTargetId(gestureTargetId) || !deps.selectedTextLayerId) return
    const next = textTargetId(deps.selectedTextLayerId)
    if (next !== gestureTargetId) setGestureTargetId(next)
  }, [deps.selectedTextLayerId, gestureTargetId, setGestureTargetId])
}
