'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useCustomizer } from '@/components/shop/customizer/CustomizerContext'
import {
  drawChestLayer,
  loadChestImages,
  measureChestLayer,
  type ChestImages,
  type ChestLayer,
} from '@/components/shop/customizer/chestLayer'

const PREVIEW_WIDTH = 2000
const LIVE_WIDTH = 1000

export function useChestLayer(layer: ChestLayer | null, productType: string) {
  const { liveComposite } = useCustomizer()
  const [images, setImages] = useState<ChestImages | null>(null)
  const [preview, setPreview] = useState<{ layer: ChestLayer; url: string } | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [releases, setReleases] = useState(0)

  const carUrl = layer?.carUrl ?? null
  const logoSrc = layer?.logo?.enabled ? layer.logo.src : null
  const ready = !!images && images.carUrl === carUrl && images.logoSrc === logoSrc

  useEffect(() => {
    if (!carUrl) return
    let cancelled = false
    loadChestImages(carUrl, logoSrc)
      .then((next) => {
        if (!cancelled) setImages(next)
      })
      .catch((err) => console.error('Could not draw the front car', err))
    return () => {
      cancelled = true
    }
  }, [carUrl, logoSrc])

  useEffect(
    () =>
      liveComposite.subscribe((event) => {
        if (event === 'active' && !liveComposite.active) setReleases((count) => count + 1)
      }),
    [liveComposite],
  )

  useEffect(() => {
    if (!layer || !images || !ready) return
    const draw = (width: number) => {
      canvasRef.current ??= document.createElement('canvas')
      drawChestLayer(canvasRef.current, layer, images, productType, width)
      liveComposite.publish({ chest: canvasRef.current })
      return canvasRef.current
    }
    if (liveComposite.active) {
      draw(LIVE_WIDTH)
      return
    }
    const timer = window.setTimeout(() => {
      setPreview({ layer, url: draw(PREVIEW_WIDTH).toDataURL('image/png') })
    }, 80)
    return () => window.clearTimeout(timer)
  }, [layer, images, ready, productType, liveComposite, releases])

  const getShapes = useCallback(
    () => (layer && images && ready ? measureChestLayer(layer, images, productType) : null),
    [layer, images, ready, productType],
  )

  return { preview, getShapes }
}
