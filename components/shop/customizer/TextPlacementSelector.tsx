'use client'

import styles from './styles'
import { useCustomizer, type TextPlacement } from './CustomizerContext'

interface TextPlacementSelectorProps {
  placement: TextPlacement
  onChange: (p: TextPlacement) => void
  disabled?: boolean
  oppositeFeeLabel?: string
}

export default function TextPlacementSelector({
  placement,
  onChange,
  disabled = false,
  oppositeFeeLabel,
}: TextPlacementSelectorProps) {
  const { artworkSide } = useCustomizer()
  const otherSide = artworkSide === 'front' ? 'back' : 'front'
  const options: { value: TextPlacement; label: string }[] = [
    { value: 'same', label: `${artworkSide}, with your car` },
    { value: 'opposite', label: `${otherSide} of the garment` },
  ]

  return (
    <section className={styles.presetSection} aria-label="Text placement">
      <h2 className={styles.presetSectionTitle}>Text Placement</h2>
      <p className={styles.presetSectionIntro}>
        Your car is on the {artworkSide}. Where should the text go?
        {oppositeFeeLabel && ` Printing on the ${otherSide} too is ${oppositeFeeLabel} per item.`}
      </p>
      <div className="flex flex-wrap gap-2">
        {options.map((opt) => {
          const isActive = placement === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChange(opt.value)}
              disabled={disabled}
              aria-pressed={isActive}
              className={`h-10 min-w-[120px] px-5 text-xs font-sub font-bold uppercase tracking-widest border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                isActive
                  ? 'border-ignition bg-ignition/10 text-white'
                  : 'border-border bg-carbon text-muted hover:border-white/30 hover:text-white'
              }`}
            >
              {opt.label}
              {opt.value === 'opposite' && oppositeFeeLabel && (
                <span className="ml-1.5 text-ignition">{oppositeFeeLabel}</span>
              )}
            </button>
          )
        })}
      </div>
    </section>
  )
}
