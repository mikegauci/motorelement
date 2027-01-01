'use client'

import { useEffect } from 'react'
import { Minus, Plus } from 'lucide-react'
import { MAX_CAR_ROTATION } from '@/lib/shop/carRotation'
import { useCustomizer } from '../CustomizerContext'
import type { TiltControls } from '../gestures'

export default function TiltRow({ label, tilt, idleClass }: { label: string; tilt: TiltControls; idleClass: string }) {
  const { liveComposite } = useCustomizer()
  const button = `flex h-9 items-center justify-center border transition-colors disabled:opacity-40 ${idleClass}`
  const settle = () => liveComposite.setActive(false)

  useEffect(() => () => liveComposite.setActive(false), [liveComposite])

  return (
    <div role="group" aria-label={`${label} tilt`} className="flex items-center gap-1.5">
      <button
        type="button"
        aria-label="Tilt left"
        disabled={tilt.degrees <= -MAX_CAR_ROTATION}
        onClick={() => tilt.set(tilt.degrees - 1)}
        className={`${button} w-11 shrink-0`}
      >
        <Minus size={14} aria-hidden />
      </button>
      <input
        type="range"
        min={-MAX_CAR_ROTATION}
        max={MAX_CAR_ROTATION}
        step={1}
        value={tilt.degrees}
        aria-label={`${label} tilt`}
        aria-valuetext={`${tilt.degrees} degrees`}
        onPointerDown={() => liveComposite.setActive(true)}
        onPointerUp={settle}
        onPointerCancel={settle}
        onLostPointerCapture={settle}
        onTouchEnd={settle}
        onTouchCancel={settle}
        onBlur={settle}
        onChange={(event) => tilt.set(Number(event.target.value))}
        className="h-9 min-w-0 flex-1 accent-ignition"
      />
      <button
        type="button"
        aria-label="Tilt right"
        disabled={tilt.degrees >= MAX_CAR_ROTATION}
        onClick={() => tilt.set(tilt.degrees + 1)}
        className={`${button} w-11 shrink-0`}
      >
        <Plus size={14} aria-hidden />
      </button>
      <span className="w-9 shrink-0 text-center text-xs font-semibold tabular-nums text-white">{tilt.degrees}°</span>
      {tilt.autoDegrees !== 0 && (
        <button
          type="button"
          aria-label={`Level the ${label.toLowerCase()} automatically`}
          disabled={tilt.degrees === tilt.autoDegrees}
          onClick={() => tilt.set(tilt.autoDegrees)}
          className={`${button} shrink-0 px-2.5 font-sub text-[11px] font-bold uppercase tracking-widest`}
        >
          Auto
        </button>
      )}
    </div>
  )
}
