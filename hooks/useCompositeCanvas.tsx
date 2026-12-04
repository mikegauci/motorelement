'use client'

import { useRef, useEffect, useState, type ReactNode } from 'react'
import type { MockupPlacement, PrintZoneCornerImage, TextLayer } from '@/components/shop/customizer/types'
import {
  loadImageElement,
  drawCompositeContent,
  getTextLayerBounds,
  getPrintZoneCornerTextPosition,
  clampAdjust,
} from '@/components/shop/customizer/helpers'
import { useCustomizer, type ArtworkSide, type TextPlacement } from '@/components/shop/customizer/CustomizerContext'

const COMPOSITE_EXPORT_SIZE = 2048
function compositeCanvasHeight(layoutW: number) {
  return layoutW + Math.ceil(layoutW * 0.22)
}

interface CompositeCanvasDeps {
  transparentCarUrlForPreset: string | null
  selectedBackgroundSrc: string | null
  selectedBackgroundIsCustom: boolean
  selectedPreset: { id: string; label?: string } | undefined
  isCustomSavedSelection: boolean
  selectedCustomBg: { label?: string } | null
  carAdjustXPct: number
  setCarAdjustXPct: (v: number) => void
  carAdjustYPct: number
  setCarAdjustYPct: (v: number) => void
  carScale: number
  compositionZoom: number
  setCompositionZoom: (v: number | ((prev: number) => number)) => void
  bgScale: number
  textLayersRef: React.RefObject<TextLayer[]>
  textLayers: TextLayer[]
  selectedTextLayerId: string | null
  updateTextLayer: (id: string, patch: Partial<TextLayer>) => void
  backgroundControlsLocked: boolean
  showResults: boolean
  desktopDragEnabled: boolean
  textPlacement: TextPlacement
  artworkSide: ArtworkSide
  productType: string
  mockupPlacement: MockupPlacement
  mockupBaseNaturalWidth: number | null
  mockupBaseNaturalHeight: number | null
  printZoneCornerImage: PrintZoneCornerImage
}

export function useCompositeCanvas(deps: CompositeCanvasDeps) {
  const {
    setCompositeDataUrl,
    setArtworkOnlyDataUrl,
    setTextOnlyDataUrl,
    setCornersOnlyDataUrl,
  } = useCustomizer()
  const compositeStageRef = useRef<HTMLDivElement>(null)
  const compositeCanvasRef = useRef<HTMLCanvasElement>(null)
  const compositeRenderRef = useRef(() => {})
  const carAdjustXRef = useRef(0)
  const carAdjustYRef = useRef(0)
  const carScaleRef = useRef(1)
  const compositionZoomRef = useRef(1)
  const bgScaleRef = useRef(1)
  const textPlacementRef = useRef<TextPlacement>('same')
  const artworkSideRef = useRef<ArtworkSide>('front')
  const productTypeRef = useRef('t-shirt')
  const mockupPlacementRef = useRef<MockupPlacement>({ xPct: 0.5, yPct: 0.5, scale: 1 })
  const mockupBaseNaturalWidthRef = useRef<number | null>(null)
  const mockupBaseNaturalHeightRef = useRef<number | null>(null)
  const printZoneCornerImageRef = useRef<PrintZoneCornerImage>(deps.printZoneCornerImage)
  const printZoneCornerImageElementRef = useRef<HTMLImageElement | null>(null)
  const artworkOnlyCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const textOnlyCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const cornersOnlyCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const resultCardRef = useRef<HTMLDivElement>(null)

  const [mobileCompositePreviewSrc, setMobileCompositePreviewSrc] = useState('')
  const [showMobileResultDock, setShowMobileResultDock] = useState(false)

  const paintRafRef = useRef<number | null>(null)
  function schedulePaint() {
    if (paintRafRef.current !== null) return
    paintRafRef.current = requestAnimationFrame(() => {
      paintRafRef.current = null
      compositeRenderRef.current()
    })
  }
  useEffect(() => {
    return () => {
      if (paintRafRef.current !== null) {
        cancelAnimationFrame(paintRafRef.current)
        paintRafRef.current = null
      }
    }
  }, [])

  const carDragRef = useRef({
    active: false,
    pointerId: null as number | null,
    startX: 0,
    startY: 0,
    startOffsetX: 0,
    startOffsetY: 0,
  })
  const textDragRef = useRef({
    active: false,
    pointerId: null as number | null,
    layerId: null as string | null,
    startPointerX: 0,
    startPointerY: 0,
    startSize: 1,
    startHeight: 1,
    startXPct: 0,
    startYPct: 0,
  })

  // Sync refs for paint callback
  useEffect(() => {
    carAdjustXRef.current = deps.carAdjustXPct
    carAdjustYRef.current = deps.carAdjustYPct
    carScaleRef.current = deps.carScale
    compositionZoomRef.current = deps.compositionZoom
    bgScaleRef.current = deps.bgScale
    schedulePaint()
  }, [deps.carAdjustXPct, deps.carAdjustYPct, deps.carScale, deps.compositionZoom, deps.bgScale])

  useEffect(() => { schedulePaint() }, [deps.textLayers])

  useEffect(() => {
    printZoneCornerImageRef.current = deps.printZoneCornerImage
    schedulePaint()
  }, [deps.printZoneCornerImage])

  useEffect(() => {
    const src = deps.printZoneCornerImage.enabled ? deps.printZoneCornerImage.src : null
    if (!src) {
      printZoneCornerImageElementRef.current = null
      schedulePaint()
      return
    }
    let cancelled = false
    loadImageElement(src).then((img) => {
      if (cancelled) return
      printZoneCornerImageElementRef.current = img
      schedulePaint()
    }).catch(() => {
      if (cancelled) return
      printZoneCornerImageElementRef.current = null
      schedulePaint()
    })
    return () => { cancelled = true }
  }, [deps.printZoneCornerImage.enabled, deps.printZoneCornerImage.src])

  useEffect(() => {
    textPlacementRef.current = deps.textPlacement
    artworkSideRef.current = deps.artworkSide
    productTypeRef.current = deps.productType
    mockupPlacementRef.current = deps.mockupPlacement
    mockupBaseNaturalWidthRef.current = deps.mockupBaseNaturalWidth
    mockupBaseNaturalHeightRef.current = deps.mockupBaseNaturalHeight
    if (deps.textPlacement === 'same') {
      // Clear stale split exports so the mockup falls back to compositeDataUrl.
      setArtworkOnlyDataUrl(null)
      setTextOnlyDataUrl(null)
    }
    schedulePaint()
  }, [
    deps.textPlacement,
    deps.artworkSide,
    deps.productType,
    deps.mockupPlacement,
    deps.mockupBaseNaturalWidth,
    deps.mockupBaseNaturalHeight,
    setArtworkOnlyDataUrl,
    setTextOnlyDataUrl,
  ])

  function getPrintZoneSide() {
    return textPlacementRef.current === 'opposite'
      ? (artworkSideRef.current === 'front' ? 'back' : 'front')
      : artworkSideRef.current
  }

  function getPrintZoneCornerOptions() {
    return {
      productType: productTypeRef.current,
      side: getPrintZoneSide(),
      placement: mockupPlacementRef.current,
      mockupBaseNaturalWidth: mockupBaseNaturalWidthRef.current,
      mockupBaseNaturalHeight: mockupBaseNaturalHeightRef.current,
    }
  }

  // Canvas paint loop
  useEffect(() => {
    if (!deps.transparentCarUrlForPreset) return
    const stage = compositeStageRef.current
    const canvas = compositeCanvasRef.current
    if (!stage || !canvas) return
    let cancelled = false
    let bgImg: HTMLImageElement | null = null
    let carImg: HTMLImageElement | null = null
    function paint() {
      if (cancelled || !carImg) return
      if (deps.selectedBackgroundSrc && !bgImg) return
      const cssSize = Math.min(Math.floor(stage!.clientWidth), 720)
      if (cssSize < 2) return
      const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 3))
      const pixelSize = Math.max(COMPOSITE_EXPORT_SIZE, Math.round(cssSize * dpr))
      const pixelH = compositeCanvasHeight(pixelSize)
      if (canvas!.width !== pixelSize) canvas!.width = pixelSize
      if (canvas!.height !== pixelH) canvas!.height = pixelH
      const ctx = canvas!.getContext('2d', { alpha: true })!
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'
      ctx.clearRect(0, 0, pixelSize, pixelH)
      const sharedOpts = {
        cropBackgroundToArtwork: deps.selectedBackgroundIsCustom,
        carOffsetXPct: carAdjustXRef.current, carOffsetYPct: carAdjustYRef.current,
        carScale: carScaleRef.current, textLayers: deps.textLayersRef.current ?? [],
        compositionZoom: compositionZoomRef.current,
        bgScale: bgScaleRef.current,
        productType: productTypeRef.current,
        mockupPlacement: mockupPlacementRef.current,
        printZoneSide: getPrintZoneSide(),
        mockupBaseNaturalWidth: mockupBaseNaturalWidthRef.current,
        mockupBaseNaturalHeight: mockupBaseNaturalHeightRef.current,
        printZoneCornerImage: printZoneCornerImageRef.current,
        printZoneCornerImageElement: printZoneCornerImageElementRef.current,
      }
      const layers = deps.textLayersRef.current ?? []
      const hasCornerText = layers.some((l) => !!l.printZoneCorner)
      const hasCornerImage =
        !!printZoneCornerImageRef.current.enabled &&
        !!printZoneCornerImageElementRef.current
      const hasCornerItems = hasCornerText || hasCornerImage

      drawCompositeContent(ctx, pixelSize, deps.selectedBackgroundSrc ? bgImg : null, carImg, {
        ...sharedOpts,
        omitCornerItems: true,
      })
      try {
        const dataUrl = canvas!.toDataURL('image/png')
        setMobileCompositePreviewSrc(dataUrl)
        setCompositeDataUrl(dataUrl)
      } catch (_) { /* ignore */ }

      if (hasCornerItems) {
        try {
          if (!cornersOnlyCanvasRef.current) cornersOnlyCanvasRef.current = document.createElement('canvas')
          const cCanvas = cornersOnlyCanvasRef.current
          if (cCanvas.width !== pixelSize) cCanvas.width = pixelSize
          if (cCanvas.height !== pixelH) cCanvas.height = pixelH
          const cCtx = cCanvas.getContext('2d', { alpha: true })!
          cCtx.setTransform(1, 0, 0, 1, 0, 0)
          cCtx.imageSmoothingEnabled = true; cCtx.imageSmoothingQuality = 'high'
          drawCompositeContent(cCtx, pixelSize, deps.selectedBackgroundSrc ? bgImg : null, carImg, {
            ...sharedOpts,
            omitArtwork: true,
            omitFreeText: true,
            mockupPlacement: { xPct: 0.5, yPct: 0.5, scale: 1 },
          })
          setCornersOnlyDataUrl(cCanvas.toDataURL('image/png'))
        } catch (_) { /* ignore */ }
      } else {
        setCornersOnlyDataUrl(null)
      }

      if (textPlacementRef.current === 'opposite') {
        try {
          if (!artworkOnlyCanvasRef.current) artworkOnlyCanvasRef.current = document.createElement('canvas')
          const aCanvas = artworkOnlyCanvasRef.current
          if (aCanvas.width !== pixelSize) aCanvas.width = pixelSize
          if (aCanvas.height !== pixelH) aCanvas.height = pixelH
          const aCtx = aCanvas.getContext('2d', { alpha: true })!
          aCtx.setTransform(1, 0, 0, 1, 0, 0)
          aCtx.imageSmoothingEnabled = true; aCtx.imageSmoothingQuality = 'high'
          drawCompositeContent(aCtx, pixelSize, deps.selectedBackgroundSrc ? bgImg : null, carImg, {
            ...sharedOpts,
            omitText: true,
          })
          setArtworkOnlyDataUrl(aCanvas.toDataURL('image/png'))
        } catch (_) { /* ignore */ }

        try {
          if (!textOnlyCanvasRef.current) textOnlyCanvasRef.current = document.createElement('canvas')
          const tCanvas = textOnlyCanvasRef.current
          if (tCanvas.width !== pixelSize) tCanvas.width = pixelSize
          if (tCanvas.height !== pixelH) tCanvas.height = pixelH
          const tCtx = tCanvas.getContext('2d', { alpha: true })!
          tCtx.setTransform(1, 0, 0, 1, 0, 0)
          tCtx.imageSmoothingEnabled = true; tCtx.imageSmoothingQuality = 'high'
          drawCompositeContent(tCtx, pixelSize, deps.selectedBackgroundSrc ? bgImg : null, carImg, {
            ...sharedOpts,
            omitArtwork: true,
            omitCornerItems: true,
            mockupPlacement: { xPct: 0.5, yPct: 0.5, scale: 1 },
          })
          setTextOnlyDataUrl(tCanvas.toDataURL('image/png'))
        } catch (_) { /* ignore */ }
      }
    }
    compositeRenderRef.current = paint
    const bgPromise = deps.selectedBackgroundSrc ? loadImageElement(deps.selectedBackgroundSrc) : Promise.resolve(null)
    Promise.all([bgPromise, loadImageElement(deps.transparentCarUrlForPreset)]).then(([nextBgImg, nextCarImg]) => {
      if (cancelled) return
      bgImg = nextBgImg; carImg = nextCarImg; paint()
    })
    const ro = new ResizeObserver(() => paint())
    ro.observe(stage)
    return () => { cancelled = true; compositeRenderRef.current = () => {}; ro.disconnect() }
  }, [deps.selectedBackgroundSrc, deps.selectedBackgroundIsCustom, deps.transparentCarUrlForPreset])

  useEffect(() => {
    if (!deps.transparentCarUrlForPreset) {
      setMobileCompositePreviewSrc('')
      setCompositeDataUrl(null)
      setArtworkOnlyDataUrl(null)
      setTextOnlyDataUrl(null)
      setCornersOnlyDataUrl(null)
    }
  }, [deps.transparentCarUrlForPreset, setCompositeDataUrl, setArtworkOnlyDataUrl, setTextOnlyDataUrl, setCornersOnlyDataUrl])

  // Mobile dock visibility
  useEffect(() => {
    if (!deps.showResults) { setShowMobileResultDock(false); return }
    function syncMobileDockVisibility() {
      const card = resultCardRef.current
      if (!card) { setShowMobileResultDock(false); return }
      const rect = card.getBoundingClientRect()
      setShowMobileResultDock(rect.bottom < 2400)
    }
    syncMobileDockVisibility()
    window.addEventListener('scroll', syncMobileDockVisibility, { passive: true })
    window.addEventListener('resize', syncMobileDockVisibility)
    return () => { window.removeEventListener('scroll', syncMobileDockVisibility); window.removeEventListener('resize', syncMobileDockVisibility) }
  }, [deps.showResults])

  // Pointer helpers
  function getCompositePointerPixel(e: React.PointerEvent) {
    const stage = compositeStageRef.current
    const canvas = compositeCanvasRef.current
    if (!stage || !canvas) return null
    const rect = stage.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null
    return {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height),
    }
  }

  function handleCompositePointerDown(e: React.PointerEvent) {
    if (!deps.transparentCarUrlForPreset) return
    const stage = compositeStageRef.current
    const canvas = compositeCanvasRef.current
    if (!stage) return
    if (deps.selectedTextLayerId && canvas) {
      const activeLayer = (deps.textLayersRef.current ?? []).find((l) => l.id === deps.selectedTextLayerId)
      const pointer = getCompositePointerPixel(e)
      if (activeLayer && pointer) {
        const ctx = canvas.getContext('2d', { alpha: true })
        if (ctx) {
          const bounds = getTextLayerBounds(ctx, canvas.width, activeLayer, getPrintZoneCornerOptions())
          if (bounds) {
            const pad = Math.max(10, canvas.width * 0.015)
            const inBounds =
              pointer.x >= bounds.left - pad && pointer.x <= bounds.left + bounds.width + pad &&
              pointer.y >= bounds.top - pad && pointer.y <= bounds.top + bounds.height + pad
            if (inBounds) {
              const drag = textDragRef.current
              const anchorPosition = activeLayer.printZoneCorner
                ? getPrintZoneCornerTextPosition(canvas.width, canvas.height, activeLayer.printZoneCorner, getPrintZoneCornerOptions())
                : null
              drag.active = true; drag.pointerId = e.pointerId; drag.layerId = activeLayer.id
              drag.startPointerX = pointer.x; drag.startPointerY = pointer.y
              drag.startSize = Math.max(1, canvas.width)
              drag.startHeight = Math.max(1, canvas.height)
              drag.startXPct = anchorPosition?.xPct ?? activeLayer.xPct
              drag.startYPct = anchorPosition?.yPct ?? activeLayer.yPct
              stage.setPointerCapture?.(e.pointerId)
              return
            }
          }
        }
      }
    }
    const drag = carDragRef.current
    drag.active = true; drag.pointerId = e.pointerId
    drag.startX = e.clientX; drag.startY = e.clientY
    drag.startOffsetX = deps.carAdjustXPct; drag.startOffsetY = deps.carAdjustYPct
    stage.setPointerCapture?.(e.pointerId)
  }

  function handleCompositePointerMove(e: React.PointerEvent) {
    const tDrag = textDragRef.current
    if (tDrag.active && tDrag.pointerId === e.pointerId) {
      const pointer = getCompositePointerPixel(e)
      if (!pointer || !tDrag.layerId) return
      deps.updateTextLayer(tDrag.layerId, {
        printZoneCorner: null,
        xPct: tDrag.startXPct + (pointer.x - tDrag.startPointerX) / tDrag.startSize,
        yPct: tDrag.startYPct + (pointer.y - tDrag.startPointerY) / tDrag.startHeight,
      })
      return
    }
    const drag = carDragRef.current
    if (!drag.active || drag.pointerId !== e.pointerId) return
    const stage = compositeStageRef.current
    if (!stage) return
    const size = Math.max(1, stage.clientWidth)
    deps.setCarAdjustXPct(clampAdjust(drag.startOffsetX + (e.clientX - drag.startX) / size))
    deps.setCarAdjustYPct(clampAdjust(drag.startOffsetY + (e.clientY - drag.startY) / size))
  }

  function handleCompositePointerUp(e: React.PointerEvent) {
    const tDrag = textDragRef.current
    if (tDrag.active && tDrag.pointerId === e.pointerId) {
      tDrag.active = false; tDrag.pointerId = null; tDrag.layerId = null
      compositeStageRef.current?.releasePointerCapture?.(e.pointerId)
      return
    }
    const drag = carDragRef.current
    if (!drag.active || drag.pointerId !== e.pointerId) return
    drag.active = false; drag.pointerId = null
    compositeStageRef.current?.releasePointerCapture?.(e.pointerId)
  }

  function beginTextDragAt(xPct: number, yPct: number) {
    const canvas = compositeCanvasRef.current
    const layerId = deps.selectedTextLayerId
    if (!canvas || !layerId) return null
    const layer = (deps.textLayersRef.current ?? []).find((l) => l.id === layerId)
    if (!layer || layer.printZoneCorner) return null
    const ctx = canvas.getContext('2d', { alpha: true })
    if (!ctx) return null
    const bounds = getTextLayerBounds(ctx, canvas.width, layer, getPrintZoneCornerOptions())
    if (!bounds) return null
    const x = xPct * canvas.width
    const y = yPct * canvas.height
    const pad = Math.max(16, canvas.width * 0.04)
    const inBounds =
      x >= bounds.left - pad && x <= bounds.left + bounds.width + pad &&
      y >= bounds.top - pad && y <= bounds.top + bounds.height + pad
    if (!inBounds) return null
    const startXPct = layer.xPct
    const startYPct = layer.yPct
    return (dxPct: number, dyPct: number) => {
      deps.updateTextLayer(layerId, {
        xPct: Math.min(1, Math.max(0, startXPct + dxPct)),
        yPct: Math.min(1, Math.max(0, startYPct + dyPct)),
      })
    }
  }

  function renderHiddenCanvas(): ReactNode {
    return (
      <div
        ref={compositeStageRef}
        style={{ position: 'absolute', left: -9999, width: 720, height: 720, visibility: 'hidden', pointerEvents: 'none' }}
        aria-hidden
      >
        <canvas ref={compositeCanvasRef} width={720} height={720} />
      </div>
    )
  }

  return {
    compositeRenderRef,
    resultCardRef,
    mobileCompositePreviewSrc,
    showMobileResultDock,
    renderHiddenCanvas,
    beginTextDragAt,
  }
}
