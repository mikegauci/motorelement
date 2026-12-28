import { CORNER_OPTIONS } from '../constants'
import styles from '../styles'
import type { PrintZoneCorner } from '../types'
import CornerIcon from './CornerIcon'

interface CornerPickerProps {
  label: string
  corner: PrintZoneCorner
  options?: Array<{ value: PrintZoneCorner; label: string }>
  disabled?: boolean
  onPick: (corner: PrintZoneCorner) => void
}

export default function CornerPicker({ label, corner, options = CORNER_OPTIONS, disabled, onPick }: CornerPickerProps) {
  return (
    <div className={styles.printZoneCornerGrid} role="group" aria-label={label}>
      {options.map(({ value, label: name }) => (
        <button
          key={value}
          type="button"
          aria-pressed={corner === value}
          aria-label={name}
          title={name}
          className={`${styles.printZoneCornerBtn} ${corner === value ? styles.printZoneCornerBtnActive : ''}`}
          onClick={() => onPick(value)}
          disabled={disabled}
        >
          <CornerIcon corner={value} />
        </button>
      ))}
    </div>
  )
}
