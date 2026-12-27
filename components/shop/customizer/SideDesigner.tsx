'use client'

import type { ReactNode } from 'react'
import { ChevronDown, Plus } from 'lucide-react'
import styles from './styles'
import type { ArtworkSide } from './CustomizerContext'

export type DesignItemId = 'background' | 'car' | 'second' | 'logo' | 'text'

export interface DesignItem {
  id: DesignItemId
  title: string
  summary: string
  content: ReactNode
  alwaysOpen?: boolean
}

export interface DesignAddition {
  id: DesignItemId
  label: string
  detail?: string
  onAdd: () => void
}

interface SideDesignerProps {
  twoSided: boolean
  carSide: ArtworkSide
  onCarSideChange: ((side: ArtworkSide) => void) | null
  side: ArtworkSide
  onSideChange: (side: ArtworkSide) => void
  contents: Record<ArtworkSide, string[]>
  feeLabel?: string
  notes: string[]
  items: DesignItem[]
  additions: DesignAddition[]
  openItem: DesignItemId | null
  onOpenItem: (id: DesignItemId | null) => void
  disabled?: boolean
}

const SIDES: Array<{ value: ArtworkSide; label: string }> = [
  { value: 'front', label: 'Front' },
  { value: 'back', label: 'Back' },
]

const CHOICE = 'border px-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50'

function choiceTone(active: boolean) {
  return active
    ? 'border-ignition bg-ignition/10 text-white'
    : 'border-border bg-carbon text-muted hover:border-white/30 hover:text-white'
}

export default function SideDesigner({
  twoSided,
  carSide,
  onCarSideChange,
  side,
  onSideChange,
  contents,
  feeLabel,
  notes,
  items,
  additions,
  openItem,
  onOpenItem,
  disabled = false,
}: SideDesignerProps) {
  return (
    <section aria-label="Design each side">
      {twoSided && onCarSideChange && (
        <div className="mb-6">
          <h2 className={styles.presetSectionTitle}>Your car goes on the</h2>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Car side">
            {SIDES.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-label={`Car on ${value}`}
                aria-pressed={carSide === value}
                disabled={disabled}
                onClick={() => {
                  if (carSide !== value) onCarSideChange(value)
                }}
                className={`${CHOICE} h-11 !text-center font-sub text-xs font-bold uppercase tracking-widest ${choiceTone(carSide === value)}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {twoSided && (
        <>
          <h2 className={styles.presetSectionTitle}>Design each side</h2>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Side to edit">
            {SIDES.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-label={`Edit ${value}`}
                aria-pressed={side === value}
                onClick={() => onSideChange(value)}
                className={`${CHOICE} min-h-14 py-2 ${choiceTone(side === value)}`}
              >
                <span className="block font-sub text-xs font-bold uppercase tracking-widest text-white">
                  {label}
                  {feeLabel && value !== carSide && <span className="ml-1.5 text-ignition">{feeLabel}</span>}
                </span>
                <span className="mt-0.5 block text-xs text-muted">{contents[value].join(', ') || 'Empty'}</span>
              </button>
            ))}
          </div>
          {notes.map((note) => (
            <p key={note} className={`${styles.hint} mt-2`}>{note}</p>
          ))}
        </>
      )}

      <div className={twoSided ? 'mt-4' : ''}>
        {items.map((item) => {
          const open = item.alwaysOpen || openItem === item.id
          return (
            <div key={item.id} className="border-b border-border first:border-t">
              <button
                type="button"
                aria-expanded={open}
                disabled={item.alwaysOpen}
                onClick={() => onOpenItem(open ? null : item.id)}
                className="flex min-h-14 w-full items-center gap-3 bg-transparent py-2 text-left"
              >
                <span className="shrink-0 font-sub text-sm font-bold uppercase tracking-widest text-white">{item.title}</span>
                <span className="min-w-0 flex-1 truncate text-right text-xs text-muted">{item.summary}</span>
                {!item.alwaysOpen && (
                  <ChevronDown
                    size={18}
                    aria-hidden
                    className={`shrink-0 text-muted transition-transform ${open ? 'rotate-180' : ''}`}
                  />
                )}
              </button>
              {open && <div className="pb-5 pt-1">{item.content}</div>}
            </div>
          )
        })}
      </div>

      {additions.length > 0 && (
        <div className="mt-4 grid gap-2">
          {additions.map((addition) => (
            <button
              key={addition.id}
              type="button"
              onClick={addition.onAdd}
              disabled={disabled}
              className="flex min-h-12 items-center gap-3 border border-dashed border-ignition/60 bg-carbon px-3 py-2 text-left transition-colors hover:border-ignition hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus size={18} className="shrink-0 text-ignition" aria-hidden />
              <span className="min-w-0">
                <span className="block font-sub text-xs font-bold uppercase tracking-widest text-white">{addition.label}</span>
                {addition.detail && <span className="block text-xs text-muted">{addition.detail}</span>}
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
