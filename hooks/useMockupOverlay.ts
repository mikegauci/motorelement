'use client'

import { useMemo } from 'react'
import { useCustomizer } from '@/components/shop/customizer/CustomizerContext'
import { getChestPrintZone, getCornerPrintZone, getMockupPrintZone } from '@/components/shop/customizer/constants'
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
    twoCar,
    chestDataUrl,
  } = useCustomizer()

  const showsChest = twoCar && mockupViewSide !== artworkSide
  const hasBothSides = twoCar || (!!artworkUrl && !isFrontOnlyProduct(productType))

  let overlayUrl: string | null = null
  let overlayLayerKey: keyof LiveCompositeLayers | null = null
  if (showsChest) {
    overlayUrl = chestDataUrl
    overlayLayerKey = 'chest'
  } else if (mockupViewSide === artworkSide) {
    overlayUrl = compositeDataUrl ?? artworkUrl
    overlayLayerKey = 'composite'
  } else {
    overlayUrl = textOnlyDataUrl
    overlayLayerKey = 'textOnly'
  }

  const cornersLayerKey: 'corners' | 'otherCorners' = mockupViewSide === artworkSide ? 'corners' : 'otherCorners'
  const cornersUrl =
    showsChest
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

  const cornersPz = useMemo(
    () => (showsChest ? pz : getCornerPrintZone(productType, mockupViewSide, selectedSizeTitle)),
    [showsChest, pz, productType, mockupViewSide, selectedSizeTitle],
  )

  return { showsChest, hasBothSides, overlayUrl, overlayLayerKey, cornersUrl, cornersLayerKey, pz, cornersPz }
}
