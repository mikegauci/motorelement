import { buildPrintAreaPng } from './helpers'
import { rotatedCarUrl } from './carDrawing'
import { buildChestPrintPng, type ChestLayer } from './chestLayer'
import type { PrintExportMultiplierOverrides } from './constants'
import type { MockupPlacement } from './types'
import type { ArtworkSide } from './CustomizerContext'

export interface PrintFileSources {
  artworkUrl: string | null
  carRotation: number
  compositeDataUrl: string | null
  textOnlyDataUrl: string | null
  cornersOnlyDataUrl: string | null
  otherCornersDataUrl: string | null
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

export function printSourceFor(sources: PrintFileSources): string | null {
  return sources.compositeDataUrl ?? sources.artworkUrl
}

export function buildPrintFileBlobs(sources: PrintFileSources): PrintFileBlobs | null {
  const printSource = printSourceFor(sources)
  if (!printSource) return null
  const textSide = oppositeSideOf(sources.artworkSide)
  const { textOnlyDataUrl, otherCornersDataUrl } = sources
  const hasOppositeFile = sources.oppositeSideHasContent && !!(textOnlyDataUrl ?? otherCornersDataUrl)

  return {
    artwork: buildPrintAreaPng(
      printSource,
      sources.mockupPlacement,
      sources.productType,
      sources.artworkSide,
      sources.printMultiplierOverrides,
      sources.cornersOnlyDataUrl,
      sources.sizeTitle,
    ),
    artworkSide: sources.artworkSide,
    text: sources.chestLayer
      ? buildChestPrintPng(sources.chestLayer, sources.productType)
      : hasOppositeFile
        ? buildPrintAreaPng(
            textOnlyDataUrl,
            { xPct: 0.5, yPct: 0.5, scale: 1 },
            sources.productType,
            textSide,
            sources.printMultiplierOverrides,
            otherCornersDataUrl,
            sources.sizeTitle,
          )
        : null,
    textSide,
  }
}

async function buildRotatedCarPrintBlob(sources: PrintFileSources, artworkUrl: string): Promise<Blob> {
  return buildPrintAreaPng(
    await rotatedCarUrl(artworkUrl, sources.carRotation),
    sources.mockupPlacement,
    sources.productType,
    sources.artworkSide,
    sources.printMultiplierOverrides,
    null,
    sources.sizeTitle,
  )
}

export function buildCarOnlyPrintBlob(sources: PrintFileSources): Promise<Blob> | null {
  return sources.artworkUrl ? buildRotatedCarPrintBlob(sources, sources.artworkUrl) : null
}
