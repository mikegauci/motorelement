'use client'

import { HelpCircle, Minus, Plus, RotateCcw } from 'lucide-react'
import type { GestureTarget, MockupGestureController } from './gestures'
import CornerIcon from './parts/CornerIcon'
import type { GestureOutline } from '@/hooks/useMockupGestures'

interface MockupGestureBarProps {
  targets: GestureTarget[]
  selectedTarget: GestureTarget | null
  onSelect: (id: string | null) => void
  onReset: (id: string) => void
  onHelp: () => void
  logoControls: Pick<MockupGestureController, 'logoCorner' | 'logoCorners' | 'moveLogo' | 'resizeLogo'>
  tone?: 'page' | 'overlay'
}

function gestureHint(target: GestureTarget) {
  if (target.kind === 'logo') return 'Drag it to another corner. Pinch to resize.'
  if (target.canDrag && target.canScale) return 'Drag up or down to move. Pinch to resize.'
  if (target.canDrag) return 'Drag up or down to move.'
  if (target.canScale) return 'Pinch to resize.'
  return ''
}

export default function MockupGestureBar({
  targets,
  selectedTarget,
  onSelect,
  onReset,
  onHelp,
  logoControls,
  tone = 'page',
}: MockupGestureBarProps) {
  if (targets.length === 0) return null
  const chipIdle = tone === 'overlay'
    ? 'border-border/60 bg-black/50 text-muted hover:text-white'
    : 'border-border bg-obsidian text-muted hover:text-white'
  return (
    <div className="mb-2 flex flex-col gap-1.5">
      <div
        role="group"
        aria-label="Choose what to move or resize"
        className="flex gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {targets.map((target) => {
          const active = selectedTarget?.id === target.id
          return (
            <button
              key={target.id}
              type="button"
              aria-pressed={active}
              aria-label={target.ariaLabel}
              onClick={() => onSelect(active ? null : target.id)}
              className={`shrink-0 whitespace-nowrap border px-3 py-1.5 font-sub text-[11px] font-bold uppercase tracking-widest transition-colors ${
                active ? 'border-ignition bg-ignition/20 text-white' : chipIdle
              }`}
            >
              {target.label}
            </button>
          )
        })}
      </div>
      {selectedTarget?.kind === 'logo' && (
        <div className="flex gap-1.5">
          <div role="group" aria-label={`${selectedTarget.ariaLabel} position`} className="flex flex-1 gap-1.5">
            {logoControls.logoCorners.map((corner) => {
              const active = logoControls.logoCorner === corner.value
              return (
                <button
                  key={corner.value}
                  type="button"
                  aria-pressed={active}
                  aria-label={corner.label}
                  onClick={() => logoControls.moveLogo(corner.value)}
                  className={`flex h-9 flex-1 items-center justify-center border transition-colors ${
                    active ? 'border-ignition bg-ignition/20 text-white' : chipIdle
                  }`}
                >
                  <CornerIcon corner={corner.value} />
                </button>
              )
            })}
          </div>
          <div role="group" aria-label={`${selectedTarget.ariaLabel} size`} className="flex gap-1.5">
            <button
              type="button"
              aria-label="Smaller"
              onClick={() => logoControls.resizeLogo(-0.02)}
              className={`flex h-9 w-11 items-center justify-center border transition-colors ${chipIdle}`}
            >
              <Minus size={14} aria-hidden />
            </button>
            <button
              type="button"
              aria-label="Larger"
              onClick={() => logoControls.resizeLogo(0.02)}
              className={`flex h-9 w-11 items-center justify-center border transition-colors ${chipIdle}`}
            >
              <Plus size={14} aria-hidden />
            </button>
          </div>
        </div>
      )}
      <div className="flex items-center gap-1.5">
        <p className="min-w-0 flex-1 text-[11px] leading-4 text-muted" role="status" aria-live="polite">
          {selectedTarget
            ? `${selectedTarget.label} selected. ${gestureHint(selectedTarget)} Tap outside it to finish.`
            : 'Tap the design or a chip to choose what to edit.'}
        </p>
        {selectedTarget && (
          <button
            type="button"
            onClick={() => onReset(selectedTarget.id)}
            aria-label={`Reset ${selectedTarget.ariaLabel.toLowerCase()} position and size`}
            className={`flex h-7 shrink-0 items-center gap-1 border px-2.5 font-sub text-[11px] font-bold uppercase tracking-widest transition-colors ${chipIdle}`}
          >
            <RotateCcw size={12} aria-hidden />
            Reset
          </button>
        )}
        <button
          type="button"
          onClick={onHelp}
          aria-label="Show touch controls guide"
          className={`flex h-7 w-7 shrink-0 items-center justify-center border transition-colors ${chipIdle}`}
        >
          <HelpCircle size={14} aria-hidden />
        </button>
      </div>
    </div>
  )
}

export function GestureOutlineBox({ outline }: { outline: GestureOutline | null }) {
  if (!outline) return null
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute border-2 border-ignition shadow-[0_0_0_1px_rgba(0,0,0,0.45)]"
      style={{
        left: `${outline.left}%`,
        top: `${outline.top}%`,
        width: `${outline.width}%`,
        height: `${outline.height}%`,
      }}
    />
  )
}
