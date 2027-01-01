'use client'

import { useLayoutEffect, useRef, useEffect, useCallback, useState } from 'react'
import { X, ZoomIn, ZoomOut } from 'lucide-react'
import { useCustomizer } from './CustomizerContext'
import { loadImageElement } from './helpers'
import { clampDpr, letterbox, printZoneRect, drawArtworkClipped, sourceAspect } from './canvas'
import { getArtworkRect, unionRect, type Rect } from './placement'
import type { GestureFrames } from './gestures'
import MockupGestureBar, { GestureOutlineBox } from './MockupGestureBar'
import { useMockupOverlay } from '@/hooks/useMockupOverlay'
import { hasSeenGestureGuide, useMockupGestures } from '@/hooks/useMockupGestures'

interface Props {
  open: boolean
  onClose: () => void
}

export default function MockupPreviewModal({ open, onClose }: Props) {
  const {
    mockupPlacement,
    tshirtBaseImage,
    artworkSide,
    mockupViewSide,
    setMockupViewSide,
    carGenerating,
    mockupGestures,
    setGestureGuideOpen,
    liveComposite,
  } = useCustomizer()

  const { hasBothSides, overlayUrl, overlayLayerKey, cornersUrl, cornersLayerKey, pz, cornersPz } =
    useMockupOverlay()

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const baseImgRef = useRef<HTMLImageElement | null>(null)
  const artworkImgRef = useRef<HTMLImageElement | null>(null)
  const cornersImgRef = useRef<HTMLImageElement | null>(null)

  const offscreenRef = useRef<HTMLCanvasElement | null>(null)

  const [zoomedIn, setZoomedIn] = useState(true)
  const framesRef = useRef<GestureFrames | null>(null)
  const useLiveLayersRef = useRef(false)
  const livePaintRafRef = useRef<number | null>(null)
  const gestures = useMockupGestures({
    canvasRef,
    framesRef,
    side: mockupViewSide,
    available: open && !carGenerating && (!!overlayUrl || !!cornersUrl),
  })
  const refreshOutlineRef = useRef(gestures.refreshOutline)
  useLayoutEffect(() => { refreshOutlineRef.current = gestures.refreshOutline })

  useEffect(() => {
    if (!open) return

    const scrollY = window.scrollY
    const { style } = document.body
    const previousStyles = {
      overflow: style.overflow,
      position: style.position,
      top: style.top,
      width: style.width,
    }

    style.overflow = 'hidden'
    style.position = 'fixed'
    style.top = `-${scrollY}px`
    style.width = '100%'

    return () => {
      style.overflow = previousStyles.overflow
      style.position = previousStyles.position
      style.top = previousStyles.top
      style.width = previousStyles.width
      window.scrollTo(0, scrollY)
    }
  }, [open])

  const paint = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const baseImg = baseImgRef.current
    const liveLayers = useLiveLayersRef.current ? liveComposite.layers : null
    const liveOverlay = liveLayers && overlayLayerKey
      ? liveLayers[overlayLayerKey]
      : null
    const artworkImg: HTMLImageElement | HTMLCanvasElement | null = liveOverlay ?? artworkImgRef.current

    const size = Math.min(1200, window.innerWidth - 48, window.innerHeight - 120)
    const dpr = clampDpr()
    const px = Math.round(size * dpr)
    if (canvas.width !== px) canvas.width = px
    if (canvas.height !== px) canvas.height = px
    canvas.style.width = `${size}px`
    canvas.style.height = `${size}px`

    const ctx = canvas.getContext('2d', { alpha: false })!
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.fillStyle = '#111'
    ctx.fillRect(0, 0, px, px)

    if (!baseImg) {
      framesRef.current = null
      refreshOutlineRef.current()
      return
    }

    const MAX_OFFSCREEN_PX = 6144
    const live = liveComposite.active
    const artNaturalW = (artworkImgRef.current ?? cornersImgRef.current)?.naturalWidth ?? 0
    const required = artNaturalW > 0 && pz.widthPct > 0 && !live
      ? Math.ceil(artNaturalW / pz.widthPct)
      : 0
    const fullSize = Math.min(MAX_OFFSCREEN_PX, Math.max(live ? px : px * 2, required))
    if (!offscreenRef.current) offscreenRef.current = document.createElement('canvas')
    const off = offscreenRef.current
    if (off.width !== fullSize) off.width = fullSize
    if (off.height !== fullSize) off.height = fullSize
    const offCtx = off.getContext('2d', { alpha: false })!
    offCtx.imageSmoothingEnabled = true
    offCtx.imageSmoothingQuality = 'high'
    offCtx.fillStyle = '#111'
    offCtx.fillRect(0, 0, fullSize, fullSize)

    const baseRect = letterbox(baseImg.naturalWidth, baseImg.naturalHeight, fullSize)
    offCtx.drawImage(baseImg, baseRect.x, baseRect.y, baseRect.w, baseRect.h)

    const pzr = printZoneRect(baseRect, pz)
    const cornersZone = printZoneRect(baseRect, cornersPz)
    const zone = unionRect(pzr, cornersZone)
    const isOppositeSideTextOnly = mockupViewSide !== artworkSide
    const overlayPlacement = isOppositeSideTextOnly
      ? { xPct: 0.5, yPct: 0.5, scale: 1 }
      : mockupPlacement
    if (artworkImg) {
      drawArtworkClipped(offCtx, artworkImg, pzr, overlayPlacement)
    }
    const cornersImg = liveLayers ? (cornersUrl ? liveLayers[cornersLayerKey] : null) : cornersImgRef.current
    if (cornersImg) {
      drawArtworkClipped(offCtx, cornersImg, cornersZone, { xPct: 0.5, yPct: 0.5, scale: 1 })
    }

    let sx: number
    let sy: number
    let cropSide: number
    if (zoomedIn) {
      const padding = 0.01
      const cropCx = zone.x + zone.w / 2
      const cropCy = zone.y + zone.h / 2
      cropSide = Math.max(zone.w, zone.h) * (1 + padding)
      sx = Math.max(0, Math.min(cropCx - cropSide / 2, fullSize - cropSide))
      sy = Math.max(0, Math.min(cropCy - cropSide / 2, fullSize - cropSide))
    } else {
      cropSide = fullSize
      sx = 0
      sy = 0
    }

    ctx.drawImage(off, sx, sy, cropSide, cropSide, 0, 0, px, px)

    const frameImg = artworkImg ?? cornersImg
    if (frameImg) {
      const toVisible = (r: Rect): Rect => ({
        x: ((r.x - sx) / cropSide) * px,
        y: ((r.y - sy) / cropSide) * px,
        w: (r.w / cropSide) * px,
        h: (r.h / cropSide) * px,
      })
      const aspect = sourceAspect(frameImg)
      framesRef.current = {
        overlay: toVisible(getArtworkRect(pzr, aspect, overlayPlacement)),
        corners: toVisible(getArtworkRect(cornersZone, cornersImg ? sourceAspect(cornersImg) : aspect, { xPct: 0.5, yPct: 0.5, scale: 1 })),
        zone: toVisible(zone),
      }
    } else {
      framesRef.current = null
    }
    refreshOutlineRef.current()
  }, [mockupPlacement, pz, cornersPz, zoomedIn, mockupViewSide, artworkSide, liveComposite, overlayLayerKey, cornersUrl, cornersLayerKey])

  const paintRef = useRef(paint)
  useLayoutEffect(() => { paintRef.current = paint })

  useEffect(() => {
    if (open) paint()
  }, [open, paint])

  useEffect(() => {
    if (!open) return
    const unsubscribe = liveComposite.subscribe((event) => {
      if (event === 'active' && liveComposite.active) useLiveLayersRef.current = true
      if (!useLiveLayersRef.current || livePaintRafRef.current !== null) return
      livePaintRafRef.current = requestAnimationFrame(() => {
        livePaintRafRef.current = null
        paintRef.current()
      })
    })
    return () => {
      unsubscribe()
      if (livePaintRafRef.current !== null) {
        cancelAnimationFrame(livePaintRafRef.current)
        livePaintRafRef.current = null
      }
      useLiveLayersRef.current = false
    }
  }, [open, liveComposite])

  useEffect(() => {
    if (!open || !gestures.enabled || hasSeenGestureGuide()) return
    setGestureGuideOpen(true)
  }, [open, gestures.enabled, setGestureGuideOpen])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    const promises: Promise<void>[] = []

    if (tshirtBaseImage) {
      promises.push(
        loadImageElement(tshirtBaseImage).then((img) => {
          if (!cancelled) baseImgRef.current = img
        }).catch(() => {
          if (!cancelled) baseImgRef.current = null
        })
      )
    }
    if (overlayUrl) {
      promises.push(
        loadImageElement(overlayUrl).then((img) => {
          if (!cancelled) artworkImgRef.current = img
        }).catch(() => {
          if (!cancelled) artworkImgRef.current = null
        })
      )
    } else {
      artworkImgRef.current = null
    }
    if (cornersUrl) {
      promises.push(
        loadImageElement(cornersUrl).then((img) => {
          if (!cancelled) cornersImgRef.current = img
        }).catch(() => {
          if (!cancelled) cornersImgRef.current = null
        })
      )
    } else {
      cornersImgRef.current = null
    }

    Promise.all(promises).then(() => {
      if (cancelled) return
      if (!liveComposite.active) useLiveLayersRef.current = false
      paintRef.current()
    })

    return () => { cancelled = true }
  }, [open, tshirtBaseImage, overlayUrl, cornersUrl, liveComposite])

  useEffect(() => {
    if (!open) return
    function onResize() { paintRef.current() }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [open])

  useEffect(() => {
    if (!open) return
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const tiltControls = gestures.selectedTarget && mockupGestures ? mockupGestures.tiltControls(gestures.selectedTarget.id) : null

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center overflow-hidden overscroll-contain bg-black/85 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute -top-10 right-0 p-1.5 text-muted hover:text-white transition"
          aria-label="Close preview"
        >
          <X size={22} />
        </button>
        <button
          onClick={() => setZoomedIn((v) => !v)}
          className="absolute -top-10 left-0 flex items-center gap-1.5 rounded border border-border/40 bg-black/40 px-3 py-1.5 text-sm text-muted hover:text-white hover:border-border/70 transition"
          aria-label={zoomedIn ? 'Zoom out' : 'Zoom in'}
        >
          {zoomedIn ? <ZoomOut size={16} /> : <ZoomIn size={16} />}
          <span>{zoomedIn ? 'Zoom Out' : 'Zoom In'}</span>
        </button>
        {hasBothSides && (
          <div className="absolute -top-10 left-1/2 -translate-x-1/2 flex gap-1 rounded border border-border/40 bg-black/40 p-1">
            {(['front', 'back'] as const).map((side) => {
              const isActive = mockupViewSide === side
              return (
                <button
                  key={side}
                  type="button"
                  onClick={() => setMockupViewSide(side)}
                  aria-pressed={isActive}
                  className={`px-3 py-1 text-[11px] font-sub font-bold uppercase tracking-widest border transition-colors cursor-pointer ${
                    isActive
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
        <div className="relative">
          <canvas
            ref={canvasRef}
            {...(gestures.handlers ?? {})}
            style={gestures.enabled ? { touchAction: gestures.selectedTarget ? 'none' : 'pan-y' } : undefined}
            className="block rounded border border-border/50"
            aria-label="Mockup preview"
          />
          <GestureOutlineBox outline={gestures.outline} target={gestures.selectedTarget} tilt={tiltControls} />
        </div>
        {gestures.enabled && mockupGestures && (
          <div className="mt-3 w-0 min-w-full">
            <MockupGestureBar
              targets={gestures.targets}
              selectedTarget={gestures.selectedTarget}
              onSelect={mockupGestures.select}
              onReset={mockupGestures.reset}
              onHelp={() => setGestureGuideOpen(true)}
              cornerControls={gestures.selectedTarget && mockupGestures.cornerControls(gestures.selectedTarget.id)}
              canTilt={!!tiltControls}
              tone="overlay"
            />
          </div>
        )}
      </div>
    </div>
  )
}
