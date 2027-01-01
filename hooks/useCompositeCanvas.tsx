'use client'

import { useLayoutEffect, useRef, useEffect, useState, type ReactNode } from 'react'
import type { MockupPlacement, PrintZoneCorner, TextLayer } from '@/components/shop/customizer/types'
import {
  loadImageElement,
  drawCompositeContent,
  drawCornerItems,
  drawFreeText,
  getCompositeLayout,
  getCornerCanvasSize,
  getFreeTextBounds,
  getPrintZoneCornerAnchor,
  layoutCornerItems,
} from '@/components/shop/customizer/helpers'
import { isEmblemPresetUrl } from '@/components/shop/customizer/constants'
import type { Rect } from '@/components/shop/customizer/placement'
import { hasLogo, hasText, type DesignSides } from '@/components/shop/customizer/sideContent'
import { useCustomizer, type ArtworkSide } from '@/components/shop/customizer/CustomizerContext'
import { otherSide } from '@/lib/shop/oppositeSide'

const COMPOSITE_EXPORT_SIZE = 2048
const COMPOSITE_LIVE_SIZE = 1024
const GESTURE_MEASURE_SIZE = 512
const CENTERED_PLACEMENT: MockupPlacement = { xPct: 0.5, yPct: 0.5, scale: 1 }
const SIDES: ArtworkSide[] = ['front', 'back']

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
  carRotation: number
  compositionZoom: number
  setCompositionZoom: (v: number | ((prev: number) => number)) => void
  bgScale: number
  sides: DesignSides
  otherSideHasCar: boolean
  selectedTextLayerId: string | null
  updateTextLayer: (id: string, patch: Partial<TextLayer>) => void
  backgroundControlsLocked: boolean
  showResults: boolean
  desktopDragEnabled: boolean
  artworkSide: ArtworkSide
  productType: string
  mockupPlacement: MockupPlacement
  mockupBaseNaturalWidth: number | null
  mockupBaseNaturalHeight: number | null
  sizeTitle: string | null
}

export interface CompositeGestureGeometry {
  heightRatio: number
  car: Rect | null
  background: Rect | null
  sides: Record<ArtworkSide, { texts: Array<{ id: string; rect: Rect; corner: boolean }>; logo: Rect | null }>
}

export function useCompositeCanvas(deps: CompositeCanvasDeps) {
  const {
    setCompositeDataUrl,
    setTextOnlyDataUrl,
    setCornersOnlyDataUrl,
    setOtherCornersDataUrl,
    setLogosReady,
    liveComposite,
  } = useCustomizer()
  const bgImgRef = useRef<HTMLImageElement | null>(null)
  const carImgRef = useRef<HTMLImageElement | null>(null)
  const measureCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const compositeStageRef = useRef<HTMLDivElement>(null)
  const compositeCanvasRef = useRef<HTMLCanvasElement>(null)
  const compositeRenderRef = useRef(() => {})
  const carAdjustXRef = useRef(0)
  const carAdjustYRef = useRef(0)
  const carScaleRef = useRef(1)
  const carRotationRef = useRef(0)
  const compositionZoomRef = useRef(1)
  const bgScaleRef = useRef(1)
  const artworkSideRef = useRef<ArtworkSide>('front')
  const productTypeRef = useRef('t-shirt')
  const mockupPlacementRef = useRef<MockupPlacement>({ xPct: 0.5, yPct: 0.5, scale: 1 })
  const mockupBaseNaturalWidthRef = useRef<number | null>(null)
  const mockupBaseNaturalHeightRef = useRef<number | null>(null)
  const sizeTitleRef = useRef<string | null>(null)
  const sidesRef = useRef(deps.sides)
  useLayoutEffect(() => { sidesRef.current = deps.sides })
  const otherSideHasCarRef = useRef(deps.otherSideHasCar)
  useLayoutEffect(() => { otherSideHasCarRef.current = deps.otherSideHasCar })
  const logoElementsRef = useRef<Partial<Record<ArtworkSide, { src: string; image: HTMLImageElement }>>>({})
  const textOnlyCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const cornersOnlyCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const otherCornersCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const resultCardRef = useRef<HTMLDivElement>(null)

  const [mobileCompositePreviewSrc, setMobileCompositePreviewSrc] = useState('')
  const [showMobileResultDock, setShowMobileResultDock] = useState(false)
  const [paintedCarUrl, setPaintedCarUrl] = useState<string | null>(null)

  const paintRafRef = useRef<number | null>(null)
  function schedulePaint() {
    if (paintRafRef.current !== null) return
    paintRafRef.current = requestAnimationFrame(() => {
      paintRafRef.current = null
      compositeRenderRef.current()
    })
  }
  useEffect(() => {
    return liveComposite.subscribe((event) => {
      if (event === 'active' && !liveComposite.active) schedulePaint()
    })
  }, [liveComposite])
  useEffect(() => {
    return () => {
      if (paintRafRef.current !== null) {
        cancelAnimationFrame(paintRafRef.current)
        paintRafRef.current = null
      }
    }
  }, [])

  // Sync refs for paint callback
  useEffect(() => {
    carAdjustXRef.current = deps.carAdjustXPct
    carAdjustYRef.current = deps.carAdjustYPct
    carScaleRef.current = deps.carScale
    carRotationRef.current = deps.carRotation
    compositionZoomRef.current = deps.compositionZoom
    bgScaleRef.current = deps.bgScale
    schedulePaint()
  }, [deps.carAdjustXPct, deps.carAdjustYPct, deps.carScale, deps.carRotation, deps.compositionZoom, deps.bgScale])

  const frontLogoSrc = hasLogo(deps.sides.front.logo) ? deps.sides.front.logo.src : null
  const backLogoSrc = hasLogo(deps.sides.back.logo) ? deps.sides.back.logo.src : null
  const [paintedLogos, setPaintedLogos] = useState<Record<ArtworkSide, string | null>>({ front: null, back: null })
  const logosReady =
    (!frontLogoSrc || paintedLogos.front === frontLogoSrc || (deps.otherSideHasCar && deps.artworkSide === 'back')) &&
    (!backLogoSrc || paintedLogos.back === backLogoSrc || (deps.otherSideHasCar && deps.artworkSide === 'front'))
  useEffect(() => {
    setLogosReady(logosReady)
  }, [logosReady, setLogosReady])

  useEffect(() => { schedulePaint() }, [deps.sides, deps.otherSideHasCar])

  useEffect(() => {
    let cancelled = false
    for (const [side, src] of [['front', frontLogoSrc], ['back', backLogoSrc]] as const) {
      if (logoElementsRef.current[side]?.src === src) continue
      delete logoElementsRef.current[side]
      if (!src) continue
      loadImageElement(src).then((image) => {
        if (cancelled) return
        logoElementsRef.current[side] = { src, image }
        schedulePaint()
      }).catch(() => {})
    }
    schedulePaint()
    return () => { cancelled = true }
  }, [frontLogoSrc, backLogoSrc])

  useEffect(() => {
    artworkSideRef.current = deps.artworkSide
    productTypeRef.current = deps.productType
    mockupPlacementRef.current = deps.mockupPlacement
    mockupBaseNaturalWidthRef.current = deps.mockupBaseNaturalWidth
    mockupBaseNaturalHeightRef.current = deps.mockupBaseNaturalHeight
    sizeTitleRef.current = deps.sizeTitle
    schedulePaint()
  }, [
    deps.artworkSide,
    deps.productType,
    deps.mockupPlacement,
    deps.mockupBaseNaturalWidth,
    deps.mockupBaseNaturalHeight,
    deps.sizeTitle,
  ])

  function getCornerItems(side: ArtworkSide, width: number, height: number) {
    const { texts, logo } = sidesRef.current[side]
    const loaded = logoElementsRef.current[side]
    const options = {
      productType: productTypeRef.current,
      side,
      placement: CENTERED_PLACEMENT,
      sizeTitle: sizeTitleRef.current,
      mockupBaseNaturalWidth: mockupBaseNaturalWidthRef.current,
      mockupBaseNaturalHeight: mockupBaseNaturalHeightRef.current,
    }
    const size = getCornerCanvasSize(width, height, options)
    return {
      size,
      layers: texts,
      logo,
      logoElement: loaded && loaded.src === logo.src ? loaded.image : null,
      anchorFor: (corner: PrintZoneCorner) =>
        getPrintZoneCornerAnchor(size.width, size.height, corner, options),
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
      const live = liveComposite.active
      const pixelSize = live ? COMPOSITE_LIVE_SIZE : Math.max(COMPOSITE_EXPORT_SIZE, Math.round(cssSize * dpr))
      const pixelH = compositeCanvasHeight(pixelSize)
      if (canvas!.width !== pixelSize) canvas!.width = pixelSize
      if (canvas!.height !== pixelH) canvas!.height = pixelH
      const ctx = canvas!.getContext('2d', { alpha: true })!
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'
      ctx.clearRect(0, 0, pixelSize, pixelH)
      const carSide = artworkSideRef.current
      const farSide = otherSide(carSide)

      function paintLayer(
        canvasRef: React.RefObject<HTMLCanvasElement | null>,
        show: boolean,
        publish: (url: string | null) => void,
        draw: (layerCtx: CanvasRenderingContext2D) => void,
        size = { width: pixelSize, height: pixelH },
      ) {
        if (!show) {
          if (!live) publish(null)
          return null
        }
        if (!canvasRef.current) canvasRef.current = document.createElement('canvas')
        const layerCanvas = canvasRef.current
        if (layerCanvas.width !== size.width) layerCanvas.width = size.width
        if (layerCanvas.height !== size.height) layerCanvas.height = size.height
        const layerCtx = layerCanvas.getContext('2d', { alpha: true })!
        layerCtx.setTransform(1, 0, 0, 1, 0, 0)
        layerCtx.imageSmoothingEnabled = true; layerCtx.imageSmoothingQuality = 'high'
        layerCtx.clearRect(0, 0, size.width, size.height)
        try {
          draw(layerCtx)
          if (!live) publish(layerCanvas.toDataURL('image/png'))
        } catch { /* ignore */ }
        return layerCanvas
      }

      function paintCorners(
        canvasRef: React.RefObject<HTMLCanvasElement | null>,
        side: ArtworkSide,
        publish: (url: string | null) => void,
      ) {
        const items = getCornerItems(side, pixelSize, pixelH)
        const show = hasText(items.layers.filter((l) => l.printZoneCorner)) || (hasLogo(items.logo) && !!items.logoElement)
        return paintLayer(canvasRef, show, publish, (layerCtx) => drawCornerItems(layerCtx, pixelSize, items), items.size)
      }

      drawCompositeContent(ctx, pixelSize, deps.selectedBackgroundSrc ? bgImg : null, carImg, {
        keepBackgroundDarks: isEmblemPresetUrl(deps.selectedBackgroundSrc),
        cropBackgroundToArtwork: deps.selectedBackgroundIsCustom,
        carOffsetXPct: carAdjustXRef.current, carOffsetYPct: carAdjustYRef.current,
        carScale: carScaleRef.current, carRotation: carRotationRef.current, textLayers: sidesRef.current[carSide].texts,
        compositionZoom: compositionZoomRef.current,
        bgScale: bgScaleRef.current,
      })
      if (!live) {
        try {
          const dataUrl = canvas!.toDataURL('image/png')
          setMobileCompositePreviewSrc(dataUrl)
          setCompositeDataUrl(dataUrl)
          setPaintedCarUrl(deps.transparentCarUrlForPreset)
        } catch { /* ignore */ }
      }

      const corners = paintCorners(cornersOnlyCanvasRef, carSide, setCornersOnlyDataUrl)
      const farTexts = otherSideHasCarRef.current
        ? []
        : sidesRef.current[farSide].texts.filter((l) => !l.printZoneCorner)
      const textOnly = paintLayer(textOnlyCanvasRef, hasText(farTexts), setTextOnlyDataUrl, (layerCtx) => {
        for (const layer of farTexts) drawFreeText(layerCtx, pixelSize, layer)
      })
      const otherCorners = otherSideHasCarRef.current
        ? paintLayer(otherCornersCanvasRef, false, setOtherCornersDataUrl, () => {})
        : paintCorners(otherCornersCanvasRef, farSide, setOtherCornersDataUrl)
      if (!live) {
        const next = {
          front: logoElementsRef.current.front?.src ?? null,
          back: logoElementsRef.current.back?.src ?? null,
        }
        setPaintedLogos((prev) => (prev.front === next.front && prev.back === next.back ? prev : next))
      }
      liveComposite.publish({ composite: canvas, corners, otherCorners, textOnly })
    }
    compositeRenderRef.current = paint
    const bgPromise = deps.selectedBackgroundSrc ? loadImageElement(deps.selectedBackgroundSrc) : Promise.resolve(null)
    Promise.all([bgPromise, loadImageElement(deps.transparentCarUrlForPreset)]).then(([nextBgImg, nextCarImg]) => {
      if (cancelled) return
      bgImg = nextBgImg; carImg = nextCarImg
      bgImgRef.current = nextBgImg; carImgRef.current = nextCarImg
      paint()
    })
    const ro = new ResizeObserver(() => paint())
    ro.observe(stage)
    return () => {
      cancelled = true
      compositeRenderRef.current = () => {}
      bgImgRef.current = null
      carImgRef.current = null
      ro.disconnect()
    }
  }, [deps.selectedBackgroundSrc, deps.selectedBackgroundIsCustom, deps.transparentCarUrlForPreset,
    liveComposite, setCompositeDataUrl, setTextOnlyDataUrl, setCornersOnlyDataUrl, setOtherCornersDataUrl])

  useEffect(() => {
    if (!deps.transparentCarUrlForPreset) {
      setCompositeDataUrl(null)
      setTextOnlyDataUrl(null)
      setCornersOnlyDataUrl(null)
      setOtherCornersDataUrl(null)
    }
  }, [deps.transparentCarUrlForPreset, setCompositeDataUrl, setTextOnlyDataUrl, setCornersOnlyDataUrl, setOtherCornersDataUrl])

  // Mobile dock visibility
  useEffect(() => {
    if (!deps.showResults) return
    function syncMobileDockVisibility() {
      const card = resultCardRef.current
      if (!card) { setShowMobileResultDock(false); return }
      const rect = card.getBoundingClientRect()
      setShowMobileResultDock(rect.bottom < 2400)
    }
    const frame = requestAnimationFrame(syncMobileDockVisibility)
    window.addEventListener('scroll', syncMobileDockVisibility, { passive: true })
    window.addEventListener('resize', syncMobileDockVisibility)
    return () => { cancelAnimationFrame(frame); window.removeEventListener('scroll', syncMobileDockVisibility); window.removeEventListener('resize', syncMobileDockVisibility) }
  }, [deps.showResults])

  function beginTextDragAt(xPct: number, yPct: number) {
    const canvas = compositeCanvasRef.current
    const layerId = deps.selectedTextLayerId
    if (!canvas || !layerId) return null
    const layer = SIDES.flatMap((side) => sidesRef.current[side].texts).find((l) => l.id === layerId)
    if (!layer || layer.printZoneCorner) return null
    const ctx = canvas.getContext('2d', { alpha: true })
    if (!ctx) return null
    const bounds = getFreeTextBounds(ctx, canvas.width, layer)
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

  function getGestureGeometry(): CompositeGestureGeometry | null {
    const carImg = carImgRef.current
    if (!carImg) return null
    const width = GESTURE_MEASURE_SIZE
    const height = compositeCanvasHeight(width)
    if (!measureCanvasRef.current) measureCanvasRef.current = document.createElement('canvas')
    const measure = measureCanvasRef.current
    if (measure.width !== width) measure.width = width
    if (measure.height !== height) measure.height = height
    const ctx = measure.getContext('2d')
    if (!ctx) return null
    const bgImg = deps.selectedBackgroundSrc ? bgImgRef.current : null
    const layout = getCompositeLayout(width, bgImg, carImg, {
      cropBackgroundToArtwork: deps.selectedBackgroundIsCustom,
      carOffsetXPct: carAdjustXRef.current,
      carOffsetYPct: carAdjustYRef.current,
      carScale: carScaleRef.current,
      carRotation: carRotationRef.current,
      compositionZoom: compositionZoomRef.current,
      bgScale: bgScaleRef.current,
    })
    const normalize = (r: { x: number; y: number; w: number; h: number }, size = { width, height }): Rect => ({
      x: r.x / size.width,
      y: r.y / size.height,
      w: r.w / size.width,
      h: r.h / size.height,
    })
    const measureSide = (side: ArtworkSide) => {
      const items = getCornerItems(side, width, height)
      const layout = layoutCornerItems(ctx, width, items)
      const texts = layout.texts.map(({ layer, box }) => ({ id: layer.id, corner: true, rect: normalize(box, items.size) }))
      for (const layer of sidesRef.current[side].texts) {
        const bounds = getFreeTextBounds(ctx, width, layer)
        if (!bounds) continue
        texts.push({
          id: layer.id,
          corner: false,
          rect: normalize({ x: bounds.left, y: bounds.top, w: bounds.width, h: bounds.height }),
        })
      }
      return { texts, logo: layout.logo ? normalize(layout.logo, items.size) : null }
    }
    return {
      heightRatio: height / width,
      car: normalize(layout.car),
      background: layout.hasBackground ? normalize(layout.bg) : null,
      sides: { front: measureSide('front'), back: measureSide('back') },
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
    mobileCompositePreviewSrc: paintedCarUrl && paintedCarUrl === deps.transparentCarUrlForPreset ? mobileCompositePreviewSrc : '',
    showMobileResultDock: deps.showResults && showMobileResultDock,
    paintedCarUrl: deps.transparentCarUrlForPreset ? paintedCarUrl : null,
    renderHiddenCanvas,
    beginTextDragAt,
    getGestureGeometry,
  }
}
