'use client'

import { useLayoutEffect, useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { useCustomizer } from '@/components/shop/customizer/CustomizerContext'
import {
  hitTestShapes,
  pinchFactor,
  pointerDistance,
  shapeRect,
  type GestureFrames,
  type GestureSession,
} from '@/components/shop/customizer/gestures'

const TAP_SLOP_PX = 8
const GUIDE_STORAGE_KEY = 'me_gesture_guide_seen'

interface Point {
  x: number
  y: number
}

export interface GestureOutline {
  left: number
  top: number
  width: number
  height: number
}

type Mode = 'idle' | 'pending' | 'drag' | 'pinch' | 'ignored'

function useTouchGestureMedia() {
  const [matches, setMatches] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px) and (pointer: coarse)')
    const update = () => setMatches(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])
  return matches
}

function capturePointer(element: HTMLElement, pointerId: number) {
  try {
    element.setPointerCapture(pointerId)
  } catch {
    return
  }
}

function releasePointer(element: HTMLElement, pointerId: number) {
  try {
    if (element.hasPointerCapture(pointerId)) element.releasePointerCapture(pointerId)
  } catch {
    return
  }
}

export function hasSeenGestureGuide() {
  try {
    return window.localStorage.getItem(GUIDE_STORAGE_KEY) === '1'
  } catch {
    return true
  }
}

export function markGestureGuideSeen() {
  try {
    window.localStorage.setItem(GUIDE_STORAGE_KEY, '1')
  } catch {
    return
  }
}

export function useMockupGestures({
  canvasRef,
  framesRef,
  side,
  available,
}: {
  canvasRef: RefObject<HTMLCanvasElement | null>
  framesRef: RefObject<GestureFrames | null>
  side: 'front' | 'back'
  available: boolean
}) {
  const { mockupGestures, gestureTargetId, liveComposite } = useCustomizer()
  const touchDevice = useTouchGestureMedia()
  const enabled = touchDevice && available && !!mockupGestures
  const targets = enabled && mockupGestures ? mockupGestures.targets(side) : []
  const selectedTarget = targets.find((t) => t.id === gestureTargetId) ?? null

  const [outline, setOutline] = useState<GestureOutline | null>(null)
  const [interacting, setInteracting] = useState(false)

  const stateRef = useRef({
    mode: 'idle' as Mode,
    pointers: new Map<number, Point>(),
    start: { x: 0, y: 0 } as Point,
    startHit: null as string | null,
    session: null as GestureSession | null,
    sessionFrames: null as GestureFrames | null,
    sessionPxPerClient: 1,
    dragStartX: 0,
    dragStartY: 0,
    pinchStartDistance: 0,
    pending: null as null | { kind: 'drag'; dx: number; dy: number } | { kind: 'pinch'; factor: number },
    raf: null as number | null,
  })

  const latest = useRef({ mockupGestures, gestureTargetId, side, enabled, selectedTarget })
  useLayoutEffect(() => { latest.current = { mockupGestures, gestureTargetId, side, enabled, selectedTarget } })

  const toCanvasPoint = useCallback((clientX: number, clientY: number): Point | null => {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null
    return {
      x: (clientX - rect.left) * (canvas.width / rect.width),
      y: (clientY - rect.top) * (canvas.height / rect.height),
    }
  }, [canvasRef])

  const hitAt = useCallback((client: Point) => {
    const controller = latest.current.mockupGestures
    const frames = framesRef.current
    const point = toCanvasPoint(client.x, client.y)
    if (!controller || !frames || !point) return null
    const canvas = canvasRef.current
    const pad = canvas ? canvas.width * 0.03 : 0
    return hitTestShapes(controller.shapes(latest.current.side), frames, point, pad)
  }, [canvasRef, framesRef, toCanvasPoint])

  const refreshOutline = useCallback(() => {
    const { mockupGestures: controller, gestureTargetId: id, side: currentSide, enabled: on } = latest.current
    const frames = framesRef.current
    const canvas = canvasRef.current
    if (!on || !controller || !id || !frames || !canvas || canvas.width <= 0 || canvas.height <= 0) {
      setOutline((prev) => (prev ? null : prev))
      return
    }
    const shape = controller.shapes(currentSide).find((s) => s.id === id)
    const rect = shape ? shapeRect(shape, frames) : null
    if (!rect) {
      setOutline((prev) => (prev ? null : prev))
      return
    }
    const next = {
      left: (rect.x / canvas.width) * 100,
      top: (rect.y / canvas.height) * 100,
      width: (rect.w / canvas.width) * 100,
      height: (rect.h / canvas.height) * 100,
    }
    setOutline((prev) =>
      prev &&
      Math.abs(prev.left - next.left) < 0.05 &&
      Math.abs(prev.top - next.top) < 0.05 &&
      Math.abs(prev.width - next.width) < 0.05 &&
      Math.abs(prev.height - next.height) < 0.05
        ? prev
        : next,
    )
  }, [canvasRef, framesRef])

  useEffect(() => {
    refreshOutline()
  }, [gestureTargetId, enabled, side, refreshOutline])

  const flush = useCallback(() => {
    const state = stateRef.current
    state.raf = null
    const pending = state.pending
    state.pending = null
    if (!pending || !state.session) return
    if (pending.kind === 'drag') {
      const frames = state.sessionFrames
      if (!frames) return
      const dyPx = pending.dy * state.sessionPxPerClient
      state.session.drag({
        art: frames.overlay.h > 0 ? dyPx / frames.overlay.h : 0,
        zone: frames.zone.h > 0 ? dyPx / frames.zone.h : 0,
        zoneX: frames.zone.w > 0 ? (pending.dx * state.sessionPxPerClient) / frames.zone.w : 0,
      })
    } else {
      state.session.scale(pending.factor)
    }
  }, [])

  const schedule = useCallback(() => {
    const state = stateRef.current
    if (state.raf !== null) return
    state.raf = requestAnimationFrame(flush)
  }, [flush])

  const startSession = useCallback((id: string) => {
    const state = stateRef.current
    const controller = latest.current.mockupGestures
    if (!controller) return false
    const session = controller.begin(id)
    if (!session) return false
    const canvas = canvasRef.current
    const rect = canvas?.getBoundingClientRect()
    state.session = session
    state.sessionFrames = framesRef.current
    state.sessionPxPerClient = canvas && rect && rect.height > 0 ? canvas.height / rect.height : 1
    liveComposite.setActive(true)
    setInteracting(true)
    return true
  }, [canvasRef, framesRef, liveComposite])

  const endSession = useCallback(() => {
    const state = stateRef.current
    if (state.raf !== null) {
      cancelAnimationFrame(state.raf)
      flush()
    }
    state.session = null
    state.sessionFrames = null
    state.pending = null
    liveComposite.setActive(false)
    setInteracting(false)
  }, [flush, liveComposite])

  useEffect(() => {
    const state = stateRef.current
    return () => {
      if (state.raf !== null) cancelAnimationFrame(state.raf)
      if (state.session) liveComposite.setActive(false)
    }
  }, [liveComposite])

  const targetFor = useCallback((id: string | null) => {
    const controller = latest.current.mockupGestures
    if (!controller || !id) return null
    return controller.targets(latest.current.side).find((t) => t.id === id) ?? null
  }, [])

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (!latest.current.enabled || e.pointerType === 'mouse') return
    const state = stateRef.current
    e.preventDefault()
    capturePointer(e.currentTarget, e.pointerId)
    state.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (state.pointers.size === 1) {
      state.mode = 'pending'
      state.start = { x: e.clientX, y: e.clientY }
      state.startHit = hitAt(state.start)
      return
    }
    if (state.pointers.size === 2) {
      if (state.session) endSession()
      const [a, b] = Array.from(state.pointers.values())
      const controller = latest.current.mockupGestures
      const id = latest.current.selectedTarget?.id ?? hitAt({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
      const target = targetFor(id)
      if (!controller || !target || !target.canScale) {
        state.mode = 'ignored'
        return
      }
      if (id !== latest.current.gestureTargetId) controller.select(target.id)
      if (!startSession(target.id)) {
        state.mode = 'ignored'
        return
      }
      state.pinchStartDistance = pointerDistance(a, b)
      state.mode = 'pinch'
      return
    }
    if (state.mode === 'drag' || state.mode === 'pinch') endSession()
    state.mode = 'ignored'
  }, [endSession, hitAt, startSession, targetFor])

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const state = stateRef.current
    if (!state.pointers.has(e.pointerId)) return
    state.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (state.mode === 'pending') {
      const dx = e.clientX - state.start.x
      const dy = e.clientY - state.start.y
      if (Math.hypot(dx, dy) < TAP_SLOP_PX) return
      const controller = latest.current.mockupGestures
      const target = targetFor(latest.current.selectedTarget?.id ?? null)
      if (!controller || !target || !target.canDrag) {
        state.mode = 'ignored'
        return
      }
      if (!startSession(target.id)) {
        state.mode = 'ignored'
        return
      }
      state.dragStartX = e.clientX
      state.dragStartY = e.clientY
      state.mode = 'drag'
      return
    }
    if (state.mode === 'drag') {
      state.pending = { kind: 'drag', dx: e.clientX - state.dragStartX, dy: e.clientY - state.dragStartY }
      schedule()
      return
    }
    if (state.mode === 'pinch' && state.pointers.size >= 2) {
      const [a, b] = Array.from(state.pointers.values())
      state.pending = { kind: 'pinch', factor: pinchFactor(state.pinchStartDistance, pointerDistance(a, b)) }
      schedule()
    }
  }, [schedule, startSession, targetFor])

  const onPointerEnd = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const state = stateRef.current
    if (!state.pointers.has(e.pointerId)) return
    state.pointers.delete(e.pointerId)
    releasePointer(e.currentTarget, e.pointerId)
    if (state.mode === 'pending' && e.type === 'pointerup' && state.pointers.size === 0) {
      latest.current.mockupGestures?.select(state.startHit)
    }
    if (state.mode === 'pinch' || state.mode === 'drag') {
      if (state.pointers.size === 0 || state.mode === 'pinch') endSession()
    }
    state.mode = state.pointers.size === 0 ? 'idle' : 'ignored'
  }, [endSession])

  useEffect(() => {
    if (enabled) return
    const state = stateRef.current
    if (state.session) endSession()
    state.pointers.clear()
    state.mode = 'idle'
  }, [enabled, endSession])

  return {
    enabled,
    targets,
    selectedTarget,
    outline: enabled ? outline : null,
    interacting,
    refreshOutline,
    handlers: enabled
      ? {
          onPointerDown,
          onPointerMove,
          onPointerUp: onPointerEnd,
          onPointerCancel: onPointerEnd,
        }
      : null,
  }
}
