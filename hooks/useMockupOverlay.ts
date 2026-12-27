'use client'

import { useMemo } from 'react'
import { useCustomizer, type ArtworkSide } from '@/components/shop/customizer/CustomizerContext'
import { getChestPrintZone, getMockupPrintZone } from '@/components/shop/customizer/constants'
import type { LiveCompositeLayers } from '@/components/shop/customizer/liveComposite'

export function useMockupOverlay() {
  const {
    artworkUrl,
    compositeDataUrl,
    artworkOnlyDataUrl,
    textOnlyDataUrl,
    cornersOnlyDataUrl,
    frontCornerDataUrl,
    frontCornerDetached,
    frontCornerEditing,
    productType,
    selectedSizeTitle,
    artworkSide,
    textPlacement,
    mockupViewSide,
    illustrationMode,
    twoCar,
    chestDataUrl,
  } = useCustomizer()

  const isDesignerMode = illustrationMode === 'designer'
  const showsChest = twoCar && !isDesignerMode && mockupViewSide !== artworkSide
  const hasBothSides =
    twoCar || (textPlacement === 'opposite' && !!textOnlyDataUrl) || ((frontCornerDetached || frontCornerEditing) && !isDesignerMode)
  const textSide: ArtworkSide =
    textPlacement === 'opposite' ? (artworkSide === 'front' ? 'back' : 'front') : artworkSide

  let overlayUrl: string | null = null
  let overlayLayerKey: keyof LiveCompositeLayers | null = null
  if (isDesignerMode) {
    overlayUrl = mockupViewSide === artworkSide ? artworkUrl : null
  } else if (showsChest) {
    overlayUrl = chestDataUrl
  } else if (mockupViewSide === artworkSide) {
    overlayUrl = textPlacement === 'opposite'
      ? (artworkOnlyDataUrl ?? compositeDataUrl ?? artworkUrl)
      : (compositeDataUrl ?? artworkUrl)
    overlayLayerKey = textPlacement === 'opposite' ? 'artworkOnly' : 'composite'
  } else if (textPlacement === 'opposite') {
    overlayUrl = textOnlyDataUrl
    overlayLayerKey = 'textOnly'
  }

  const cornersLayerKey: 'corners' | 'frontCorner' = mockupViewSide === textSide ? 'corners' : 'frontCorner'
  const cornersUrl =
    isDesignerMode || showsChest
      ? null
      : cornersLayerKey === 'corners'
        ? cornersOnlyDataUrl
        : frontCornerDataUrl

  const pz = useMemo(
    () =>
      showsChest
        ? getChestPrintZone(productType)
        : getMockupPrintZone(productType, mockupViewSide, selectedSizeTitle),
    [showsChest, productType, mockupViewSide, selectedSizeTitle],
  )

  return { isDesignerMode, showsChest, hasBothSides, textSide, overlayUrl, overlayLayerKey, cornersUrl, cornersLayerKey, pz }
}
