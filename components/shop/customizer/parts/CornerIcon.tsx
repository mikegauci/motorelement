import type { PrintZoneCorner } from '../types'

export default function CornerIcon({ corner }: { corner: PrintZoneCorner }) {
  const left = corner.endsWith('left')
  const top = corner.startsWith('top')
  const x = left ? 4 : 12
  const y = top ? 4 : 12
  const hLine = left
    ? { x1: 4, y1: y, x2: 10, y2: y }
    : { x1: 6, y1: y, x2: 12, y2: y }
  const vLine = top
    ? { x1: x, y1: 4, x2: x, y2: 10 }
    : { x1: x, y1: 6, x2: x, y2: 12 }
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <line {...hLine} stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <line {...vLine} stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx={x} cy={y} r="1.75" fill="currentColor" />
    </svg>
  )
}
