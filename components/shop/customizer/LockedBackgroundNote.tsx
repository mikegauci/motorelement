'use client'

import { Lock } from 'lucide-react'
import styles from './styles'

export default function LockedBackgroundNote({ name, src }: { name: string; src: string }) {
  return (
    <section className={styles.presetSection} aria-label="Drop background" data-testid="locked-background">
      <h2 className={styles.presetSectionTitle}>Drop background</h2>
      <div className="flex items-center gap-4">
        <span className="relative block h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-void">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={name} className="h-full w-full object-cover" />
        </span>
        <p className="m-0 flex max-w-[48ch] items-start gap-2 text-sm leading-relaxed text-muted">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-redline" aria-hidden />
          <span>
            This limited drop uses the <span className="text-white">{name}</span> background. You can still
            place your car, add text and a corner logo.
          </span>
        </p>
      </div>
    </section>
  )
}
