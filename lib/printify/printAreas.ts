import { optionKey } from '@/lib/supabase/queries/catalog'
import type { PrintAreaPlacement } from '@/types/product'

type PrintAreaImage = {
  src: string
  x: number
  y: number
  scale: number
  angle: number
}

export type PrintAreas = Record<string, string | PrintAreaImage[]>

function placementFor(
  placements: PrintAreaPlacement[],
  side: 'front' | 'back',
  color?: string | null
): PrintAreaPlacement | undefined {
  const onSide = placements.filter((p) => p.position === side)
  return (
    onSide.find((p) => p.color && optionKey(p.color) === optionKey(color)) ??
    onSide.find((p) => !p.color)
  )
}

function printArea(
  src: string,
  placement: PrintAreaPlacement | undefined
): string | PrintAreaImage[] {
  if (!placement) return src
  const { x, y, scale, angle } = placement
  return [{ src, x, y, scale, angle }]
}

export function buildPrintAreas({
  placements,
  artworkUrl,
  artworkSide = 'front',
  textArtworkUrl,
  textArtworkSide,
  color,
}: {
  placements: PrintAreaPlacement[]
  artworkUrl: string
  artworkSide?: 'front' | 'back'
  textArtworkUrl?: string | null
  textArtworkSide?: 'front' | 'back' | null
  color?: string | null
}): PrintAreas {
  const printAreas: PrintAreas = {
    [artworkSide]: printArea(artworkUrl, placementFor(placements, artworkSide, color)),
  }
  if (textArtworkUrl && textArtworkSide && textArtworkSide !== artworkSide) {
    printAreas[textArtworkSide] = printArea(
      textArtworkUrl,
      placementFor(placements, textArtworkSide, color)
    )
  }
  return printAreas
}
