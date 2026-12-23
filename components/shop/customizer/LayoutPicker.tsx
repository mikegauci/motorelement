'use client'

import styles from './styles'
import type { ArtworkSide } from './CustomizerContext'

export type DesignLayout = ArtworkSide | 'both'

interface LayoutPickerProps {
  layout: DesignLayout
  onChange: (layout: DesignLayout) => void
  allowBoth: boolean
  feeLabel?: string
  disabled?: boolean
}

function LayoutIcon({ layout }: { layout: DesignLayout }) {
  const shirt = 'M7 3 2 6l2 5 2-1v11h12V10l2 1 2-5-5-3c-1 2-9 2-10 0Z'
  const garments: Array<{ x: number; art: { x: number; y: number; w: number; h: number } | null }> =
    layout === 'both'
      ? [
          { x: 0, art: { x: 13, y: 8, w: 4, h: 2.5 } },
          { x: 26, art: { x: 7.5, y: 8, w: 9, h: 6 } },
        ]
      : [
          { x: 0, art: layout === 'front' ? { x: 7.5, y: 8, w: 9, h: 6 } : null },
          { x: 26, art: layout === 'back' ? { x: 7.5, y: 8, w: 9, h: 6 } : null },
        ]
  return (
    <svg viewBox="0 0 50 24" className="h-9 w-auto" fill="none" aria-hidden>
      {garments.map(({ x, art }) => (
        <g key={x} transform={`translate(${x} 0)`} opacity={art ? 1 : 0.35}>
          <path d={shirt} stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
          {art && <rect x={art.x} y={art.y} width={art.w} height={art.h} rx="0.8" className="fill-ignition" />}
        </g>
      ))}
    </svg>
  )
}

export default function LayoutPicker({ layout, onChange, allowBoth, feeLabel, disabled = false }: LayoutPickerProps) {
  const options: Array<{ value: DesignLayout; label: string; detail: string; fee?: string }> = [
    { value: 'front', label: 'Car on front', detail: 'Text on the front or back' },
    { value: 'back', label: 'Car on back', detail: 'Text on the back or front' },
    ...(allowBoth
      ? [
          {
            value: 'both' as const,
            label: 'Small front + large back',
            detail: 'Two cars or angles. Text on the back',
            fee: feeLabel,
          },
        ]
      : []),
  ]

  return (
    <section className="mb-6" aria-label="Choose your layout">
      <h2 className={styles.presetSectionTitle}>Choose your layout</h2>
      <div className={`grid gap-2 ${allowBoth ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
        {options.map((option) => {
          const active = layout === option.value
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => onChange(option.value)}
              disabled={disabled}
              aria-pressed={active}
              className={`flex items-center gap-3 border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 sm:flex-col sm:items-start ${
                active
                  ? 'border-ignition bg-ignition/10 text-white'
                  : 'border-border bg-carbon text-muted hover:border-white/30 hover:text-white'
              }`}
            >
              <LayoutIcon layout={option.value} />
              <span className="min-w-0">
                <span className="block font-sub text-xs font-bold uppercase tracking-widest text-white">
                  {option.label}
                  {option.fee && <span className="ml-1.5 whitespace-nowrap text-ignition">{option.fee}</span>}
                </span>
                <span className="mt-1 block font-body text-xs text-muted">{option.detail}</span>
              </span>
            </button>
          )
        })}
      </div>
      <p className={`${styles.hint} mt-3`}>
        This sets where your car goes. You can add text and a logo further down with any layout.
        {layout !== 'both' && feeLabel && ` Printing on both sides: ${feeLabel}.`}
      </p>
    </section>
  )
}
