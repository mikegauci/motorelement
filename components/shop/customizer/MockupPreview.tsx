'use client'

import { useLayoutEffect, useRef, useEffect, useCallback, useState } from 'react'
import { useCustomizer } from './CustomizerContext'
import { loadImageElement } from './helpers'
import { clampDpr, letterbox, printZoneRect, drawArtworkClipped, sourceAspect } from './canvas'
import { getArtworkRect, unionRect } from './placement'
import type { GestureFrames } from './gestures'
import MockupGestureBar, { GestureOutlineBox } from './MockupGestureBar'
import { useMockupOverlay } from '@/hooks/useMockupOverlay'
import { hasSeenGestureGuide, useMockupGestures } from '@/hooks/useMockupGestures'

export default function MockupPreview() {
  const {
    mockupPlacement,
    tshirtBaseImage,
    productType,
    selectedColorHex,
    setMockupThumbnailUrl,
    artworkSide,
    mockupViewSide,
    setMockupViewSide,
    setMockupBaseNaturalSize,
    carGenerating,
    mockupTextDragStart,
    mockupGestures,
    setGestureGuideOpen,
    liveComposite,
  } = useCustomizer()

  const { showsChest, hasBothSides, overlayUrl, overlayLayerKey, cornersUrl, cornersLayerKey, pz, cornersPz } =
    useMockupOverlay()

  useEffect(() => {
    if (!hasBothSides && mockupViewSide !== artworkSide) {
      setMockupViewSide(artworkSide)
    }
  }, [hasBothSides, mockupViewSide, artworkSide, setMockupViewSide])

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const baseImgRef = useRef<HTMLImageElement | null>(null)
  const artworkImgRef = useRef<HTMLImageElement | null>(null)
  const cornersImgRef = useRef<HTMLImageElement | null>(null)
  const tintCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const thumbCanvasRef = useRef<HTMLCanvasElement | null>(null)

  const artRectRef = useRef<{ x: number; y: number; w: number; h: number } | null>(null)
  const textDragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    move: (dxPct: number, dyPct: number) => void
  } | null>(null)
  const [textDragging, setTextDragging] = useState(false)
  const framesRef = useRef<GestureFrames | null>(null)
  const useLiveLayersRef = useRef(false)
  const livePaintRafRef = useRef<number | null>(null)
  const gestures = useMockupGestures({
    canvasRef,
    framesRef,
    side: mockupViewSide,
    available: !carGenerating && (!!overlayUrl || !!cornersUrl),
  })
  const refreshOutlineRef = useRef(gestures.refreshOutline)
  useLayoutEffect(() => { refreshOutlineRef.current = gestures.refreshOutline })

  const paint = useCallback(() => {
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!canvas || !container) return

    const liveLayers = useLiveLayersRef.current ? liveComposite.layers : null
    const liveOverlay = liveLayers && overlayLayerKey
      ? liveLayers[overlayLayerKey]
      : null
    const artworkSource: HTMLImageElement | HTMLCanvasElement | null = liveOverlay ?? artworkImgRef.current
    const cornersSource: HTMLImageElement | HTMLCanvasElement | null = liveLayers
      ? (cornersUrl ? liveLayers[cornersLayerKey] : null)
      : cornersImgRef.current

    const rect = container.getBoundingClientRect()
    const dpr = clampDpr()
    const baseW = Math.round(rect.width * dpr)
    const MAX_CANVAS_PX = 4096
    const artNaturalW = (artworkImgRef.current ?? cornersImgRef.current)?.naturalWidth ?? 0
    const required = artNaturalW > 0 && pz.widthPct > 0 && !liveComposite.active
      ? Math.ceil(artNaturalW / pz.widthPct)
      : 0
    const w = Math.min(MAX_CANVAS_PX, Math.max(baseW, required))
    const h = w
    if (canvas.width !== w) canvas.width = w
    if (canvas.height !== h) canvas.height = h

    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) return

    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'

    // Dark background
    ctx.fillStyle = '#181818'
    ctx.fillRect(0, 0, w, h)

    const baseImg = baseImgRef.current
    if (baseImg) {
      const baseRect = letterbox(baseImg.naturalWidth, baseImg.naturalHeight, w)
      const { x: drawX, y: drawY, w: drawW, h: drawH } = baseRect

      const isLocalMockup = tshirtBaseImage?.startsWith('/images/mockups/')
      const needsTint = !isLocalMockup && selectedColorHex && !/^#?f{3,6}$/i.test(selectedColorHex)
      if (needsTint) {
        if (!tintCanvasRef.current) tintCanvasRef.current = document.createElement('canvas')
        const tc = tintCanvasRef.current
        const tw = Math.round(drawW)
        const th = Math.round(drawH)
        if (tc.width !== tw) tc.width = tw
        if (tc.height !== th) tc.height = th
        const tctx = tc.getContext('2d', { alpha: true })!
        tctx.clearRect(0, 0, tw, th)
        tctx.drawImage(baseImg, 0, 0, tw, th)
        tctx.globalCompositeOperation = 'multiply'
        tctx.fillStyle = selectedColorHex!
        tctx.fillRect(0, 0, tw, th)
        tctx.globalCompositeOperation = 'destination-in'
        tctx.drawImage(baseImg, 0, 0, tw, th)
        tctx.globalCompositeOperation = 'source-over'
        ctx.drawImage(tc, drawX, drawY, drawW, drawH)
      } else {
        ctx.drawImage(baseImg, drawX, drawY, drawW, drawH)
      }

      const artworkImg = artworkSource
      const cornersImg = cornersSource
      const pzr = printZoneRect(baseRect, pz)
      const cornersZone = printZoneRect(baseRect, cornersPz)
      const zone = unionRect(pzr, cornersZone)

      const isOppositeSideTextOnly = mockupViewSide !== artworkSide
      const overlayPlacement = isOppositeSideTextOnly
        ? { xPct: 0.5, yPct: 0.5, scale: 1 }
        : mockupPlacement

      if (artworkImg) {
        drawArtworkClipped(ctx, artworkImg, pzr, overlayPlacement)
        const aspect = sourceAspect(artworkImg)
        artRectRef.current = getArtworkRect(pzr, aspect, overlayPlacement)
        framesRef.current = {
          overlay: artRectRef.current,
          corners: getArtworkRect(cornersZone, cornersImg ? sourceAspect(cornersImg) : aspect, { xPct: 0.5, yPct: 0.5, scale: 1 }),
          zone,
        }
      } else {
        artRectRef.current = null
        const cornersRect = cornersImg
          ? getArtworkRect(cornersZone, sourceAspect(cornersImg), { xPct: 0.5, yPct: 0.5, scale: 1 })
          : null
        framesRef.current = cornersRect ? { overlay: cornersRect, corners: cornersRect, zone } : null
      }

      if (cornersImg) {
        drawArtworkClipped(ctx, cornersImg, cornersZone, { xPct: 0.5, yPct: 0.5, scale: 1 })
      }

      {
        const isWhiteMockup =
          tshirtBaseImage?.includes('-white-') ||
          (selectedColorHex && /^#?f{3,6}$/i.test(selectedColorHex))
        ctx.strokeStyle = isWhiteMockup
          ? 'rgba(0,0,0,0.20)'
          : 'rgba(255,255,255,0.25)'
        const strokeScale = w / 600
        ctx.lineWidth = 1.5 * strokeScale
        ctx.setLineDash([8 * strokeScale, 5 * strokeScale])
        ctx.strokeRect(cornersZone.x, cornersZone.y, cornersZone.w, cornersZone.h)
        ctx.setLineDash([])
        if (!artworkImg && !cornersImg && pzr.w > 0) {
          ctx.fillStyle = isWhiteMockup ? 'rgba(0,0,0,0.38)' : 'rgba(255,255,255,0.45)'
          ctx.font = `600 ${Math.round(13 * strokeScale)}px sans-serif`
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText(isOppositeSideTextOnly ? 'ADD A LOGO OR TEXT' : 'YOUR CAR HERE', pzr.x + pzr.w / 2, pzr.y + pzr.h / 2)
        }
      }

      if ((artworkImg || cornersImg || isOppositeSideTextOnly) && pzr.w > 0 && pzr.h > 0 && !liveComposite.active) {
        try {
          const thumbSize = 280
          if (!thumbCanvasRef.current) thumbCanvasRef.current = document.createElement('canvas')
          const tc = thumbCanvasRef.current
          const aspect = zone.w / zone.h
          const tw = aspect >= 1 ? thumbSize : Math.round(thumbSize * aspect)
          const th = aspect >= 1 ? Math.round(thumbSize / aspect) : thumbSize
          if (tc.width !== tw) tc.width = tw
          if (tc.height !== th) tc.height = th
          const tctx = tc.getContext('2d', { alpha: false })!
          tctx.drawImage(canvas, zone.x, zone.y, zone.w, zone.h, 0, 0, tw, th)
          setMockupThumbnailUrl(tc.toDataURL('image/jpeg', 0.85))
        } catch { /* ignore */ }
      }
    }
    refreshOutlineRef.current()
  }, [mockupPlacement, pz, cornersPz, selectedColorHex, tshirtBaseImage, setMockupThumbnailUrl, mockupViewSide, artworkSide, liveComposite, overlayLayerKey, cornersUrl, cornersLayerKey])

  const paintRef = useRef(paint)
  useLayoutEffect(() => { paintRef.current = paint })

  useEffect(() => {
    paint()
  }, [paint])

  useEffect(() => {
    return liveComposite.subscribe((event) => {
      if (event === 'active' && liveComposite.active) useLiveLayersRef.current = true
      if (!useLiveLayersRef.current || livePaintRafRef.current !== null) return
      livePaintRafRef.current = requestAnimationFrame(() => {
        livePaintRafRef.current = null
        paintRef.current()
      })
    })
  }, [liveComposite])

  useEffect(() => {
    return () => {
      if (livePaintRafRef.current !== null) cancelAnimationFrame(livePaintRafRef.current)
    }
  }, [])

  // Load base t-shirt image
  useEffect(() => {
    if (!tshirtBaseImage) {
      baseImgRef.current = null
      setMockupBaseNaturalSize(null)
      paintRef.current()
      return
    }
    let cancelled = false
    loadImageElement(tshirtBaseImage).then((img) => {
      if (cancelled) return
      baseImgRef.current = img
      setMockupBaseNaturalSize({ width: img.naturalWidth, height: img.naturalHeight })
      paintRef.current()
    }).catch(() => {
      if (cancelled) return
      baseImgRef.current = null
      setMockupBaseNaturalSize(null)
      paintRef.current()
    })
    return () => { cancelled = true }
  }, [tshirtBaseImage, setMockupBaseNaturalSize])

  useEffect(() => {
    if (!cornersUrl) {
      cornersImgRef.current = null
      paintRef.current()
      return
    }
    let cancelled = false
    loadImageElement(cornersUrl).then((img) => {
      if (cancelled) return
      cornersImgRef.current = img
      if (!liveComposite.active) useLiveLayersRef.current = false
      paintRef.current()
    }).catch(() => {
      if (cancelled) return
      cornersImgRef.current = null
      paintRef.current()
    })
    return () => { cancelled = true }
  }, [cornersUrl, liveComposite])

  // Load artwork/composite overlay image
  useEffect(() => {
    if (!overlayUrl) {
      artworkImgRef.current = null
      paintRef.current()
      return
    }
    let cancelled = false
    loadImageElement(overlayUrl).then((img) => {
      if (cancelled) return
      artworkImgRef.current = img
      if (!liveComposite.active) useLiveLayersRef.current = false
      paintRef.current()
    }).catch(() => {
      if (cancelled) return
      artworkImgRef.current = null
      paintRef.current()
    })
    return () => { cancelled = true }
  }, [overlayUrl, liveComposite])

  // Repaint on resize
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const ro = new ResizeObserver(() => paintRef.current())
    ro.observe(container)
    return () => ro.disconnect()
  }, [])

  const guideRequestedRef = useRef(false)
  useEffect(() => {
    if (!gestures.enabled || guideRequestedRef.current) return
    const container = containerRef.current
    if (!container || hasSeenGestureGuide()) return
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || guideRequestedRef.current) return
      guideRequestedRef.current = true
      observer.disconnect()
      setGestureGuideOpen(true)
    }, { threshold: 0.6 })
    observer.observe(container)
    return () => observer.disconnect()
  }, [gestures.enabled, setGestureGuideOpen])

  const textDragAvailable = !!mockupTextDragStart && !showsChest && !gestures.enabled

  function canvasPoint(clientX: number, clientY: number) {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null
    return {
      x: (clientX - rect.left) * (canvas.width / rect.width),
      y: (clientY - rect.top) * (canvas.height / rect.height),
    }
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const art = artRectRef.current
    if (!textDragAvailable || !mockupTextDragStart || !art || art.w <= 0 || art.h <= 0) return
    const point = canvasPoint(e.clientX, e.clientY)
    if (!point) return
    const move = mockupTextDragStart((point.x - art.x) / art.w, (point.y - art.y) / art.h)
    if (!move) return
    e.preventDefault()
    textDragRef.current = { pointerId: e.pointerId, startX: point.x, startY: point.y, move }
    e.currentTarget.setPointerCapture?.(e.pointerId)
    setTextDragging(true)
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const drag = textDragRef.current
    const art = artRectRef.current
    if (!drag || drag.pointerId !== e.pointerId || !art) return
    const point = canvasPoint(e.clientX, e.clientY)
    if (!point) return
    drag.move((point.x - drag.startX) / art.w, (point.y - drag.startY) / art.h)
  }

  function handlePointerEnd(e: React.PointerEvent<HTMLCanvasElement>) {
    const drag = textDragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    textDragRef.current = null
    e.currentTarget.releasePointerCapture?.(e.pointerId)
    setTextDragging(false)
  }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const blockScrollWhileDragging = (e: TouchEvent) => {
      if (textDragRef.current) e.preventDefault()
    }
    canvas.addEventListener('touchstart', blockScrollWhileDragging, { passive: false })
    canvas.addEventListener('touchmove', blockScrollWhileDragging, { passive: false })
    return () => {
      canvas.removeEventListener('touchstart', blockScrollWhileDragging)
      canvas.removeEventListener('touchmove', blockScrollWhileDragging)
    }
  }, [])

  const tiltControls = gestures.selectedTarget && mockupGestures ? mockupGestures.tiltControls(gestures.selectedTarget.id) : null
  const sides: Array<'front' | 'back'> = ['front', 'back']

  return (
    <div className="relative w-full">
      {gestures.enabled && mockupGestures && (
        <MockupGestureBar
          targets={gestures.targets}
          selectedTarget={gestures.selectedTarget}
          onSelect={mockupGestures.select}
          onReset={mockupGestures.reset}
          onHelp={() => setGestureGuideOpen(true)}
          cornerControls={gestures.selectedTarget && mockupGestures.cornerControls(gestures.selectedTarget.id)}
          canTilt={!!tiltControls}
        />
      )}
      <div
        ref={containerRef}
        className="relative w-full aspect-square overflow-hidden border border-border bg-obsidian"
      >
        <canvas
          ref={canvasRef}
          {...(gestures.handlers ?? {
            onPointerDown: handlePointerDown,
            onPointerMove: handlePointerMove,
            onPointerUp: handlePointerEnd,
            onPointerCancel: handlePointerEnd,
          })}
          style={gestures.enabled ? { touchAction: gestures.selectedTarget ? 'none' : 'pan-y' } : undefined}
          className={`absolute inset-0 w-full h-full ${textDragAvailable ? (textDragging ? 'cursor-grabbing' : 'cursor-grab') : ''}`}
          aria-label={productType === 'mug' ? 'Mug mockup preview' : 'Product mockup preview'}
        />
        <GestureOutlineBox outline={gestures.outline} target={gestures.selectedTarget} tilt={tiltControls} />
        {hasBothSides && (
          <div className="absolute top-3 left-3 flex gap-1 bg-black/60 backdrop-blur-sm border border-border p-1 rounded">
            {sides.map((side) => {
              const isActive = mockupViewSide === side
              return (
                <button
                  key={side}
                  type="button"
                  onClick={() => setMockupViewSide(side)}
                  aria-pressed={isActive}
                  className={`px-3 py-1.5 text-[11px] font-sub font-bold uppercase tracking-widest border transition-colors cursor-pointer ${isActive
                      ? 'border-ignition bg-ignition/20 text-white'
                      : 'border-transparent text-muted hover:text-white'
                    }`}
                >
                  {side === 'front' ? 'Front' : 'Back'}
                </button>
              )
            })}
          </div>
        )}
        {carGenerating && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-void/60 backdrop-blur-sm" role="status">
            <span className="h-10 w-10 animate-spin rounded-full border-2 border-white/20 border-t-ignition" aria-hidden />
            <span className="font-sub text-xs font-bold uppercase tracking-widest text-white">Illustrating your car</span>
            <span className="font-body text-xs text-muted">Usually about a minute</span>
          </div>
        )}
      </div>
      {!tshirtBaseImage && (
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-xs text-muted">Mockup preview will appear here</span>
        </div>
      )}
    </div>
  )
}
