'use client'

import { useLayoutEffect, useEffect, useMemo, useRef } from 'react'
import type { MockupPlacement, PrintZoneCorner, PrintZoneCornerImage, TextLayer } from '@/components/shop/customizer/types'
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
  SMALL_CAR_TARGET_ID,
  cornerAfterDrag,
  layerIdFromTargetId,
  offsetWithin,
  scaleWithin,
  textTargetId,
  type CornerControls,
  type GestureDelta,
  type GestureSession,
  type GestureShape,
  type GestureTarget,
  type MockupGestureController,
  type TiltControls,
} from '@/components/shop/customizer/gestures'
import { SMALL_TEXT_SIZE_PCT, hasLogo, type DesignSides } from '@/components/shop/customizer/sideContent'
import { useCustomizer, type ArtworkSide } from '@/components/shop/customizer/CustomizerContext'
import {
  CHEST_SIZE_RANGE,
  DEFAULT_CHEST_CORNER,
  type ChestShapes,
} from '@/components/shop/customizer/chestLayer'
import type { CompositeGestureGeometry } from '@/hooks/useCompositeCanvas'

const CAR_SCALE_RANGE = { min: 0.7, max: 1.3 }
const BG_SCALE_RANGE = { min: 0.8, max: 1.2 }
const FONT_SIZE_RANGE = { min: 0.03, max: 0.25 }
const LOGO_SIZE_RANGE = { min: 0.05, max: 0.35 }

interface SmallCarGestures {
  getShapes: () => ChestShapes | null
  corner: PrintZoneCorner
  setCorner: (corner: PrintZoneCorner) => void
  sizePct: number
  setSizePct: (sizePct: number) => void
  tilt: TiltControls
}

interface MockupGestureDeps {
  smallCar: SmallCarGestures | null
  enabled: boolean
  getGeometry: () => CompositeGestureGeometry | null
  artworkSide: ArtworkSide
  viewSide: ArtworkSide
  sides: DesignSides
  carAdjustYPct: number
  setCarAdjustXPct: (v: number) => void
  setCarAdjustYPct: (v: number) => void
  carScale: number
  setCarScale: (v: number) => void
  carTilt: TiltControls
  compositionZoom: number
  bgScale: number
  setBgScale: (v: number) => void
  hasBackground: boolean
  mockupPlacement: MockupPlacement
  setMockupPlacement: (p: MockupPlacement) => void
  defaultArtworkYPct: number
  updateTextLayer: (id: string, patch: Partial<TextLayer>) => void
  selectedTextLayerId: string | null
  setSelectedTextLayerId: (id: string | null) => void
  defaultTextYPct: number
  updateLogo: (patch: Partial<PrintZoneCornerImage>) => void
}

function truncateLabel(text: string, max = 12) {
  const clean = text.trim().replace(/\s+/g, ' ')
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean
}

function editableTextLayers(layers: TextLayer[]) {
  return layers.filter((layer) => layer.visible && layer.text.trim())
}

function viewedLogo(deps: MockupGestureDeps) {
  return deps.sides[deps.viewSide].logo
}

function findTextLayer(deps: MockupGestureDeps, id: string) {
  const layerId = layerIdFromTargetId(id)
  return layerId ? deps.sides[deps.viewSide].texts.find((l) => l.id === layerId) ?? null : null
}

function showsSmallCar(deps: MockupGestureDeps, side: ArtworkSide) {
  return !!deps.smallCar && side !== deps.artworkSide
}

function itemShapes(deps: MockupGestureDeps, side: ArtworkSide) {
  return showsSmallCar(deps, side) ? deps.smallCar!.getShapes() : deps.getGeometry()?.sides[side] ?? null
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
  if (showsSmallCar(deps, side)) {
    targets.push({
      id: SMALL_CAR_TARGET_ID,
      kind: 'car',
      label: 'Car',
      ariaLabel: 'Small car',
      canDrag: true,
      canScale: true,
      inCorner: true,
    })
  }
  const layers = editableTextLayers(deps.sides[side].texts)
  layers.forEach((layer, index) => {
    const label = layers.length > 1 ? truncateLabel(layer.text) : 'Text'
    targets.push({
      id: textTargetId(layer.id),
      kind: 'text',
      label,
      ariaLabel: layers.length > 1 ? `Text ${index + 1}: ${layer.text.trim()}` : `Text: ${layer.text.trim()}`,
      canDrag: true,
      canScale: true,
      inCorner: !!layer.printZoneCorner,
    })
  })
  const { logo } = deps.sides[side]
  if (hasLogo(logo)) {
    const isBadge = !!cornerBadge(logo.presetId)
    targets.push({
      id: LOGO_TARGET_ID,
      kind: 'logo',
      label: isBadge ? 'Badge' : 'Logo',
      ariaLabel: isBadge ? 'Corner badge' : 'Corner logo',
      canDrag: true,
      canScale: true,
      inCorner: true,
    })
  }
  return targets
}

function buildShapes(deps: MockupGestureDeps, side: ArtworkSide): GestureShape[] {
  const items = itemShapes(deps, side)
  if (!items) return []
  const { logo, texts: textShapes } = items
  const ids = new Set(buildTargets(deps, side).map((t) => t.id))
  const shapes: GestureShape[] = []
  if (ids.has(LOGO_TARGET_ID) && logo) {
    shapes.push({ id: LOGO_TARGET_ID, rect: logo, frame: 'corners' })
  }
  const texts = [...textShapes].reverse()
  for (const text of texts.filter((t) => t.corner)) {
    const id = textTargetId(text.id)
    if (ids.has(id)) shapes.push({ id, rect: text.rect, frame: 'corners' })
  }
  for (const text of texts.filter((t) => !t.corner)) {
    const id = textTargetId(text.id)
    if (ids.has(id)) shapes.push({ id, rect: text.rect, frame: 'overlay' })
  }
  if (showsSmallCar(deps, side)) {
    const car = deps.smallCar!.getShapes()?.car
    if (car) shapes.push({ id: SMALL_CAR_TARGET_ID, rect: car, frame: 'overlay' })
  }
  const geometry = side === deps.artworkSide ? deps.getGeometry() : null
  if (ids.has(CAR_TARGET_ID) && geometry?.car) {
    shapes.push({ id: CAR_TARGET_ID, rect: geometry.car, frame: 'overlay' })
  }
  if (ids.has(BACKGROUND_TARGET_ID) && geometry?.background) {
    shapes.push({ id: BACKGROUND_TARGET_ID, rect: geometry.background, frame: 'overlay' })
  }
  if (ids.has(ARTWORK_TARGET_ID)) {
    shapes.push({ id: ARTWORK_TARGET_ID, rect: { x: 0, y: 0, w: 1, h: 1 }, frame: 'overlay' })
  }
  return shapes
}

function cornerOf(deps: MockupGestureDeps, id: string): PrintZoneCorner | null {
  if (id === SMALL_CAR_TARGET_ID) return deps.smallCar?.corner ?? null
  if (id === LOGO_TARGET_ID) return viewedLogo(deps).corner
  return findTextLayer(deps, id)?.printZoneCorner ?? null
}

function moveToCorner(deps: MockupGestureDeps, id: string, corner: PrintZoneCorner) {
  if (id === SMALL_CAR_TARGET_ID) deps.smallCar?.setCorner(corner)
  else if (id === LOGO_TARGET_ID) deps.updateLogo({ corner })
  else {
    const layer = findTextLayer(deps, id)
    if (layer) deps.updateTextLayer(layer.id, { printZoneCorner: corner })
  }
}

function cornerDrag(deps: () => MockupGestureDeps, id: string, start: PrintZoneCorner, presetId: string | null) {
  return (delta: GestureDelta) => {
    const corner = allowedImageCorner(cornerAfterDrag(start, delta.zoneX, delta.zone), presetId)
    if (corner !== cornerOf(deps(), id)) moveToCorner(deps(), id, corner)
  }
}

function resizeTarget(deps: MockupGestureDeps, id: string, direction: 1 | -1) {
  if (id === SMALL_CAR_TARGET_ID) deps.smallCar?.setSizePct(deps.smallCar.sizePct + direction * 0.03)
  else if (id === LOGO_TARGET_ID) {
    const { sizePct } = viewedLogo(deps)
    deps.updateLogo({ sizePct: offsetWithin(sizePct, direction * 0.02, LOGO_SIZE_RANGE.min, LOGO_SIZE_RANGE.max) })
  } else {
    const layer = findTextLayer(deps, id)
    if (!layer) return
    deps.updateTextLayer(layer.id, {
      fontSizePct: offsetWithin(layer.fontSizePct, direction * 0.005, FONT_SIZE_RANGE.min, FONT_SIZE_RANGE.max),
    })
  }
}

function buildCornerControls(deps: () => MockupGestureDeps, id: string): CornerControls | null {
  const corner = cornerOf(deps(), id)
  if (!corner) return null
  const isBadge = id === LOGO_TARGET_ID && !!cornerBadge(viewedLogo(deps()).presetId)
  return {
    corner,
    options: isBadge ? BADGE_CORNER_OPTIONS : CORNER_OPTIONS,
    move: (next) => moveToCorner(deps(), id, next),
    resize: (direction) => resizeTarget(deps(), id, direction),
  }
}

function tiltOf(deps: MockupGestureDeps, id: string): TiltControls | null {
  if (id === CAR_TARGET_ID) return deps.carTilt
  return id === SMALL_CAR_TARGET_ID ? deps.smallCar?.tilt ?? null : null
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
  if (id === SMALL_CAR_TARGET_ID) {
    if (!start.smallCar) return null
    const { corner, sizePct } = start.smallCar
    return {
      drag: cornerDrag(deps, id, corner, null),
      scale: (factor) =>
        deps().smallCar?.setSizePct(scaleWithin(sizePct, factor, CHEST_SIZE_RANGE.min, CHEST_SIZE_RANGE.max)),
    }
  }
  if (id === LOGO_TARGET_ID) {
    const { sizePct: startSize, corner, presetId } = viewedLogo(start)
    return {
      drag: cornerDrag(deps, id, corner, presetId),
      scale: (factor) =>
        start.updateLogo({
          sizePct: scaleWithin(startSize, factor, LOGO_SIZE_RANGE.min, LOGO_SIZE_RANGE.max),
        }),
    }
  }
  const layer = findTextLayer(start, id)
  if (!layer) return null
  const rect = itemShapes(start, start.viewSide)?.texts.find((t) => t.id === layer.id)?.rect
  const travel = Math.max(0.05, 1 - (rect?.h ?? 0))
  return {
    drag: layer.printZoneCorner
      ? cornerDrag(deps, id, layer.printZoneCorner, null)
      : (delta) => start.updateTextLayer(layer.id, { yPct: offsetWithin(layer.yPct, delta.art / travel, 0, 1) }),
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
    deps.carTilt.set(deps.carTilt.autoDegrees)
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
  if (id === SMALL_CAR_TARGET_ID) {
    deps.smallCar?.setCorner(DEFAULT_CHEST_CORNER)
    deps.smallCar?.setSizePct(CHEST_SIZE_RANGE.initial)
    deps.smallCar?.tilt.set(deps.smallCar.tilt.autoDegrees)
    return
  }
  if (id === LOGO_TARGET_ID) {
    const defaults = createPrintZoneCornerImage()
    deps.updateLogo({
      corner: defaults.corner,
      sizePct: cornerBadge(viewedLogo(deps).presetId)?.sizePct ?? defaults.sizePct,
    })
    return
  }
  const layer = findTextLayer(deps, id)
  if (!layer) return
  deps.updateTextLayer(layer.id, layer.printZoneCorner
    ? { fontSizePct: SMALL_TEXT_SIZE_PCT }
    : { fontSizePct: DEFAULT_TEXT_FONT_SIZE_PCT, yPct: deps.defaultTextYPct })
}

export function useMockupGestureController(deps: MockupGestureDeps) {
  const { setMockupGestures, gestureTargetId, setGestureTargetId } = useCustomizer()
  const depsRef = useRef(deps)
  useLayoutEffect(() => { depsRef.current = deps })

  const targetsKey = (['front', 'back'] as const)
    .flatMap((side) => buildTargets(deps, side).map((t) => `${side}:${t.id}:${t.label}:${t.inCorner}:${side === deps.viewSide ? cornerOf(deps, t.id) : ''}`))
    .concat([deps.carTilt, deps.smallCar?.tilt].map((tilt) => (tilt ? `tilt:${tilt.degrees}:${tilt.autoDegrees}` : '')))
    .join('|')

  const logoIsBadge = !!cornerBadge(viewedLogo(deps).presetId)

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
      cornerControls: (id) => buildCornerControls(() => depsRef.current, id),
      tiltControls: (id) => tiltOf(depsRef.current, id),
    }
  }, [setGestureTargetId])

  useEffect(() => {
    // Refresh consumers when the available targets change, even if callbacks stay stable.
    setMockupGestures(deps.enabled ? { ...controller } : null)
  }, [deps.enabled, controller, setMockupGestures, targetsKey, logoIsBadge])

  useEffect(() => () => setMockupGestures(null), [setMockupGestures])

  useEffect(() => {
    if (!layerIdFromTargetId(gestureTargetId) || !deps.selectedTextLayerId) return
    const next = textTargetId(deps.selectedTextLayerId)
    if (next !== gestureTargetId) setGestureTargetId(next)
  }, [deps.selectedTextLayerId, gestureTargetId, setGestureTargetId])
}
