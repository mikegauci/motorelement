import { buildPrintAreaPng } from './helpers'
import { buildChestPrintPng, type ChestLayer } from './chestLayer'
import type { PrintExportMultiplierOverrides } from './constants'
import type { MockupPlacement } from './types'
import type { ArtworkSide } from './CustomizerContext'

export interface PrintFileSources {
  artworkUrl: string | null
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
  const oppositeSource = sources.oppositeSideHasContent ? (textOnlyDataUrl ?? otherCornersDataUrl) : null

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
      : oppositeSource
        ? buildPrintAreaPng(
            oppositeSource,
            { xPct: 0.5, yPct: 0.5, scale: 1 },
            sources.productType,
            textSide,
            sources.printMultiplierOverrides,
            textOnlyDataUrl ? otherCornersDataUrl : null,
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
