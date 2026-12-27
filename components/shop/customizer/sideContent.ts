import { otherSide } from '@/lib/shop/oppositeSide'
import { textDefaultsFor } from '@/lib/shop/recommendations'
import { freeLogoCorner, type ChestCorner } from './chestLayer'
import { createPrintZoneCornerImage, normalizePrintZoneCornerImage } from './helpers'
import type { ArtworkSide } from './CustomizerContext'
import type { PrintZoneCorner, PrintZoneCornerImage, TextLayer } from './types'

export const SMALL_TEXT_SIZE_PCT = 0.045

export type SideLogos = Record<ArtworkSide, PrintZoneCornerImage>

export interface SideContent {
  texts: TextLayer[]
  logo: PrintZoneCornerImage
}

export type DesignSides = Record<ArtworkSide, SideContent>

export interface PlacedItems {
  layers: TextLayer[]
  logos: SideLogos
}

export function createSideLogos(): SideLogos {
  return { front: createPrintZoneCornerImage(), back: createPrintZoneCornerImage() }
}

export function normalizeSideLogos(value: unknown): SideLogos | null {
  if (!value || typeof value !== 'object') return null
  const logos = value as Record<string, unknown>
  return {
    front: normalizePrintZoneCornerImage(logos.front),
    back: normalizePrintZoneCornerImage(logos.back),
  }
}

export function hasLogo(image: PrintZoneCornerImage) {
  return image.enabled && !!image.src
}

export function hasText(layers: TextLayer[]) {
  return layers.some((layer) => layer.visible && layer.text.trim())
}

export function defaultTextYPct(side: ArtworkSide, carSide: ArtworkSide) {
  return textDefaultsFor({
    garmentColorHex: null,
    textOnArtworkSide: side === carSide,
    textSide: side,
  }).yPct
}

export function logoSlot(logos: SideLogos, side: ArtworkSide, frontOnly: boolean): ArtworkSide {
  if (!frontOnly) return side
  return !hasLogo(logos.front) && hasLogo(logos.back) ? 'back' : 'front'
}

export function contentBySide({
  layers,
  logos,
  textSide,
  frontOnly,
  chestCorner,
}: PlacedItems & {
  textSide: ArtworkSide
  frontOnly: boolean
  chestCorner: ChestCorner | null
}): DesignSides {
  const textsOn = (side: ArtworkSide) => layers.filter((layer) => (layer.side ?? textSide) === side)
  const front = textsOn('front')
  const back = textsOn('back')
  if (frontOnly) {
    return {
      front: { texts: front.length > 0 ? front : back, logo: logos[logoSlot(logos, 'front', true)] },
      back: { texts: [], logo: createPrintZoneCornerImage() },
    }
  }
  if (!chestCorner) {
    return { front: { texts: front, logo: logos.front }, back: { texts: back, logo: logos.back } }
  }
  return {
    front: {
      texts: front.map((layer) =>
        layer.printZoneCorner
          ? { ...layer, printZoneCorner: freeLogoCorner(layer.printZoneCorner, chestCorner) }
          : layer,
      ),
      logo: { ...logos.front, corner: freeLogoCorner(logos.front.corner, chestCorner) },
    },
    back: { texts: back, logo: logos.back },
  }
}

export function snapToCorner(layer: TextLayer, corner: PrintZoneCorner): TextLayer {
  return {
    ...layer,
    printZoneCorner: corner,
    fontSizePct: Math.min(layer.fontSizePct, SMALL_TEXT_SIZE_PCT),
    ...(layer.printZoneCorner
      ? {}
      : {
          printZonePreviousXPct: layer.xPct,
          printZonePreviousYPct: layer.yPct,
          printZonePreviousFontSizePct: layer.fontSizePct,
        }),
  }
}

function moveLayer(layer: TextLayer, side: ArtworkSide, carBefore: ArtworkSide, carAfter: ArtworkSide): TextLayer {
  const atDefault = !layer.printZoneCorner && layer.yPct === defaultTextYPct(layer.side ?? carBefore, carBefore)
  return { ...layer, side, ...(atDefault ? { yPct: defaultTextYPct(side, carAfter) } : {}) }
}

export function placeLayers(layers: TextLayer[], textSide: ArtworkSide): TextLayer[] {
  return layers.map((layer) => (layer.side ? layer : { ...layer, side: textSide }))
}

export function swapSides({ layers, logos }: PlacedItems, carSide: ArtworkSide): PlacedItems {
  return {
    layers: layers.map((layer) => {
      const side = layer.side ?? carSide
      return moveLayer({ ...layer, side }, otherSide(side), carSide, otherSide(carSide))
    }),
    logos: { front: logos.back, back: logos.front },
  }
}

function moveTitle(layers: TextLayer[], from: ArtworkSide): TextLayer[] {
  const to = otherSide(from)
  if (hasText(layers.filter((layer) => layer.side === to))) return layers
  return layers.map((layer) =>
    layer.side === from && !layer.printZoneCorner ? moveLayer(layer, to, from, to) : layer,
  )
}

export function withSmallCar(
  { layers, logos }: PlacedItems,
  carSide: ArtworkSide,
  chestCorner: ChestCorner,
): PlacedItems {
  const corner = hasLogo(logos.front) ? logos.front.corner : freeLogoCorner(chestCorner, chestCorner)
  const moved = carSide === 'front' ? moveTitle(layers, 'front') : layers
  return {
    layers: moved.map((layer) =>
      layer.side === 'front' && !layer.printZoneCorner ? snapToCorner(layer, corner) : layer,
    ),
    logos,
  }
}

export function withoutSmallCar({ layers, logos }: PlacedItems, carSide: ArtworkSide): PlacedItems {
  return { layers: carSide === 'front' ? moveTitle(layers, 'back') : layers, logos }
}

export function forDesigner({ layers, logos }: PlacedItems, carSide: ArtworkSide) {
  const far = otherSide(carSide)
  const textOn = (side: ArtworkSide) => hasText(layers.filter((layer) => layer.side === side))
  return {
    textSide: textOn(far) && !textOn(carSide) ? far : carSide,
    logoSide: hasLogo(logos[far]) && !hasLogo(logos[carSide]) ? far : carSide,
    dropsLogo: hasLogo(logos.front) && hasLogo(logos.back),
    mergesText: textOn('front') && textOn('back'),
  }
}
