import { buildPrintAreaPng } from './helpers'
import { buildChestPrintPng, type ChestLayer } from './chestLayer'
import type { PrintExportMultiplierOverrides } from './constants'
import type { MockupPlacement } from './types'
import type { ArtworkSide, TextPlacement } from './CustomizerContext'

export interface PrintFileSources {
  artworkUrl: string | null
  compositeDataUrl: string | null
  artworkOnlyDataUrl: string | null
  textOnlyDataUrl: string | null
  cornersOnlyDataUrl: string | null
  frontCornerDataUrl: string | null
  textPlacement: TextPlacement
  oppositeSideHasContent: boolean
  artworkSide: ArtworkSide
  mockupPlacement: MockupPlacement
  productType: string
  sizeTitle?: string | null
  printMultiplierOverrides: PrintExportMultiplierOverrides | null
  chestLayer: ChestLayer | null
}

interface PrintFileBlobs {
  artwork: Promise<Blob>
  artworkSide: ArtworkSide
  text: Promise<Blob> | null
  textSide: ArtworkSide
}

function oppositeSideOf(side: ArtworkSide): ArtworkSide {
  return side === 'front' ? 'back' : 'front'
}

function isOppositeText(
  sources: Pick<PrintFileSources, 'textPlacement' | 'textOnlyDataUrl' | 'oppositeSideHasContent'>,
) {
  return sources.textPlacement === 'opposite' && sources.oppositeSideHasContent && !!sources.textOnlyDataUrl
}

export function printSourceFor(sources: PrintFileSources): string | null {
  return isOppositeText(sources)
    ? (sources.artworkOnlyDataUrl ?? sources.compositeDataUrl ?? sources.artworkUrl)
    : (sources.compositeDataUrl ?? sources.artworkUrl)
}

export function cornersForArtworkSide(
  sources: Pick<PrintFileSources, 'textPlacement' | 'cornersOnlyDataUrl' | 'frontCornerDataUrl'>,
) {
  return sources.textPlacement === 'same' ? sources.cornersOnlyDataUrl : sources.frontCornerDataUrl
}

export function buildPrintFileBlobs(sources: PrintFileSources): PrintFileBlobs | null {
  const printSource = printSourceFor(sources)
  if (!printSource) return null
  const opposite = isOppositeText(sources)
  const textSide = oppositeSideOf(sources.artworkSide)
  const oppositeCorner =
    sources.textPlacement === 'same' && sources.oppositeSideHasContent ? sources.frontCornerDataUrl : null
  const oppositeSource = opposite ? sources.textOnlyDataUrl : oppositeCorner

  return {
    artwork: buildPrintAreaPng(
      printSource,
      sources.mockupPlacement,
      sources.productType,
      sources.artworkSide,
      sources.printMultiplierOverrides,
      cornersForArtworkSide(sources),
      sources.sizeTitle,
    ),
    artworkSide: sources.artworkSide,
    text: sources.chestLayer
      ? buildChestPrintPng(sources.chestLayer, sources.productType)
      : oppositeSource
        ? buildPrintAreaPng(
            oppositeSource,
            { xPct: 0.5, yPct: 0.5, scale: 1 },
            sources.productType,
            textSide,
            sources.printMultiplierOverrides,
            opposite ? sources.cornersOnlyDataUrl : null,
            sources.sizeTitle,
          )
        : null,
    textSide,
  }
}

export function buildCarOnlyPrintBlob(sources: PrintFileSources): Promise<Blob> | null {
  if (!sources.artworkUrl) return null
  return buildPrintAreaPng(
    sources.artworkUrl,
    sources.mockupPlacement,
    sources.productType,
    sources.artworkSide,
    sources.printMultiplierOverrides,
    null,
    sources.sizeTitle,
  )
}
