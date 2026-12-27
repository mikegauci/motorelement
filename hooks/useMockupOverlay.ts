'use client'

import { useMemo } from 'react'
import { useCustomizer } from '@/components/shop/customizer/CustomizerContext'
import { getChestPrintZone, getMockupPrintZone } from '@/components/shop/customizer/constants'
import { isFrontOnlyProduct } from '@/lib/shop/wallArt'
import type { LiveCompositeLayers } from '@/components/shop/customizer/liveComposite'

export function useMockupOverlay() {
  const {
    artworkUrl,
    compositeDataUrl,
    textOnlyDataUrl,
    cornersOnlyDataUrl,
    otherCornersDataUrl,
    productType,
    selectedSizeTitle,
    artworkSide,
    mockupViewSide,
    illustrationMode,
    twoCar,
    chestDataUrl,
  } = useCustomizer()

  const isDesignerMode = illustrationMode === 'designer'
  const showsChest = twoCar && !isDesignerMode && mockupViewSide !== artworkSide
  const hasBothSides = twoCar || (!isDesignerMode && !!artworkUrl && !isFrontOnlyProduct(productType))

  let overlayUrl: string | null = null
  let overlayLayerKey: keyof LiveCompositeLayers | null = null
  if (isDesignerMode) {
    overlayUrl = mockupViewSide === artworkSide ? artworkUrl : null
  } else if (showsChest) {
    overlayUrl = chestDataUrl
  } else if (mockupViewSide === artworkSide) {
    overlayUrl = compositeDataUrl ?? artworkUrl
    overlayLayerKey = 'composite'
  } else {
    overlayUrl = textOnlyDataUrl
    overlayLayerKey = 'textOnly'
  }

  const cornersLayerKey: 'corners' | 'otherCorners' = mockupViewSide === artworkSide ? 'corners' : 'otherCorners'
  const cornersUrl =
    isDesignerMode || showsChest
      ? null
      : cornersLayerKey === 'corners'
        ? cornersOnlyDataUrl
        : otherCornersDataUrl

  const pz = useMemo(
    () =>
      showsChest
        ? getChestPrintZone(productType)
        : getMockupPrintZone(productType, mockupViewSide, selectedSizeTitle),
    [showsChest, productType, mockupViewSide, selectedSizeTitle],
  )

  return { isDesignerMode, showsChest, hasBothSides, overlayUrl, overlayLayerKey, cornersUrl, cornersLayerKey, pz }
}
