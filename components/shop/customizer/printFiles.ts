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

export function isOppositeText(
  sources: Pick<PrintFileSources, 'textPlacement' | 'textOnlyDataUrl' | 'oppositeSideHasContent'>,
) {
  return sources.textPlacement === 'opposite' && sources.oppositeSideHasContent && !!sources.textOnlyDataUrl
}

export function printSourceFor(sources: PrintFileSources): string | null {
  return isOppositeText(sources)
    ? (sources.artworkOnlyDataUrl ?? sources.compositeDataUrl ?? sources.artworkUrl)
    : (sources.compositeDataUrl ?? sources.artworkUrl)
}

export function buildPrintFileBlobs(sources: PrintFileSources): PrintFileBlobs | null {
  const printSource = printSourceFor(sources)
  if (!printSource) return null
  const opposite = isOppositeText(sources)
  const textSide = oppositeSideOf(sources.artworkSide)
  const cornersForArtworkSide = sources.textPlacement === 'same' ? sources.cornersOnlyDataUrl : null
  const cornersForOppositeSide = sources.textPlacement === 'opposite' ? sources.cornersOnlyDataUrl : null

  return {
    artwork: buildPrintAreaPng(
      printSource,
      sources.mockupPlacement,
      sources.productType,
      sources.artworkSide,
      sources.printMultiplierOverrides,
      cornersForArtworkSide,
      sources.sizeTitle,
    ),
    artworkSide: sources.artworkSide,
    text: sources.chestLayer
      ? buildChestPrintPng(sources.chestLayer, sources.productType)
      : opposite && sources.textOnlyDataUrl
        ? buildPrintAreaPng(
            sources.textOnlyDataUrl,
            { xPct: 0.5, yPct: 0.5, scale: 1 },
            sources.productType,
            textSide,
            sources.printMultiplierOverrides,
            cornersForOppositeSide,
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
