'use client'

import { useEffect, useRef, useState } from 'react'
import { MAX_CAR_ROTATION, clampCarRotation, turnBetween } from '@/lib/shop/carRotation'
import { useCustomizer } from '../CustomizerContext'
import type { TiltControls } from '../gestures'

interface TiltDrag {
  pointerId: number
  centerX: number
  centerY: number
  startX: number
  startY: number
  startDegrees: number
  reachX: number
  reachY: number
}

const MIN_CAR_ROTATION = -MAX_CAR_ROTATION
const KEY_STEPS: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }

export default function TiltHandle({ label, tilt }: { label: string; tilt: TiltControls }) {
  const { liveComposite } = useCustomizer()
  const handleRef = useRef<HTMLDivElement>(null)
  const draggingRef = useRef(false)
  const [drag, setDrag] = useState<TiltDrag | null>(null)

  useEffect(() => () => {
    if (draggingRef.current) liveComposite.setActive(false)
  }, [liveComposite])

  function startDrag(e: React.PointerEvent<HTMLDivElement>) {
    const box = handleRef.current?.parentElement?.getBoundingClientRect()
    if (!box || drag) return
    e.preventDefault()
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    draggingRef.current = true
    liveComposite.setActive(true)
    setDrag({
      pointerId: e.pointerId,
      centerX: box.left + box.width / 2,
      centerY: box.top + box.height / 2,
      startX: e.clientX,
      startY: e.clientY,
      startDegrees: tilt.degrees,
      reachX: box.width / 2,
      reachY: -box.height / 2,
    })
  }

  function moveDrag(e: React.PointerEvent<HTMLDivElement>) {
    if (!drag || drag.pointerId !== e.pointerId) return
    const turn = turnBetween(
      { x: drag.startX - drag.centerX, y: drag.startY - drag.centerY },
      { x: e.clientX - drag.centerX, y: e.clientY - drag.centerY },
    )
    const next = clampCarRotation(drag.startDegrees + turn)
    if (next !== tilt.degrees) tilt.set(next)
  }

  function endDrag(e: React.PointerEvent<HTMLDivElement>) {
    if (!drag || drag.pointerId !== e.pointerId) return
    draggingRef.current = false
    liveComposite.setActive(false)
    setDrag(null)
  }

  const turned = drag ? ((tilt.degrees - drag.startDegrees) * Math.PI) / 180 : 0
  const position = drag
    ? {
        left: `calc(50% + ${drag.reachX * Math.cos(turned) - drag.reachY * Math.sin(turned)}px)`,
        top: `calc(50% + ${drag.reachX * Math.sin(turned) + drag.reachY * Math.cos(turned)}px)`,
      }
    : { left: 'calc(100% + 4px)', top: '-4px' }

  return (
    <>
      <div
        ref={handleRef}
        role="slider"
        tabIndex={0}
        aria-label={`${label} tilt`}
        aria-valuemin={MIN_CAR_ROTATION}
        aria-valuemax={MAX_CAR_ROTATION}
        aria-valuenow={tilt.degrees}
        aria-valuetext={`${tilt.degrees} degrees`}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onKeyDown={(e) => {
          const step = KEY_STEPS[e.key]
          if (!step) return
          e.preventDefault()
          tilt.set(tilt.degrees + step)
        }}
        className="group pointer-events-auto absolute flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none select-none items-center justify-center outline-none"
        style={position}
      >
        <span
          className={`h-[18px] w-[18px] rounded-full border-2 border-white bg-ignition shadow-md transition-transform group-focus-visible:ring-2 group-focus-visible:ring-white ${drag ? 'scale-125' : ''}`}
        />
      </div>
      {drag && (
        <span
          aria-hidden
          className="absolute left-1/2 top-full mt-3 -translate-x-1/2 rounded bg-black/80 px-2 py-1 text-xs font-semibold tabular-nums text-white"
        >
          {tilt.degrees}°
        </span>
      )}
    </>
  )
}
