'use client'

import { Check, Clock, Upload, Zap } from 'lucide-react'
import styles from './styles'
import type { IllustrationMode } from './CustomizerContext'
import {
  formatDesignerIllustrationPrice,
  formatDesignerPriorityPrice,
  formatDesignerSourceFilesPrice,
} from '@/lib/shop/designerAddons'
import { DesignerArt, InstantArt } from './IllustrationModeArt'
import CustomersCornerOptIn from './CustomersCornerOptIn'
import { CUSTOMERS_CORNER_ENABLED } from '@/lib/shop/customersCorner'

interface IllustrationChoiceProps {
  illustrationMode: IllustrationMode
  vehicleLocked: boolean
  running: boolean
  canRun: boolean
  isDone: boolean
  revCount: number
  studio: boolean
  hasPhoto: boolean
  onGenerate: () => void
  onChooseDesigner: () => void
  onUploadIllustration: () => void
  onSwitchToAi: () => void
  onCancel: () => void
  onReset: () => void
  customersCornerOptIn: boolean
  onCustomersCornerOptInChange: (checked: boolean) => void
}

function OptionCard({
  title,
  meta,
  price,
  description,
  art,
  icon,
  selected,
  disabled,
  highlight,
  onClick,
}: {
  title: string
  meta: string
  price: string
  description: string
  art?: React.ReactNode
  icon: React.ReactNode
  selected: boolean
  disabled: boolean
  highlight?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={`group flex w-full flex-col overflow-hidden border text-left transition disabled:cursor-not-allowed ${
        selected
          ? 'border-ignition bg-ignition/10'
          : 'border-border bg-carbon enabled:hover:border-white/40'
      } ${disabled && !selected ? 'opacity-60' : ''} ${highlight ? 'animate-upload-pulse' : ''}`}
    >
      {art && (
        <span className="block aspect-[16/9] w-full overflow-hidden border-b border-border bg-obsidian transition group-enabled:group-hover:brightness-110">
          {art}
        </span>
      )}
      <span className="flex flex-1 flex-col gap-1.5 p-4">
        <span className="flex items-center justify-between gap-2">
          <span className="font-sub text-sm font-bold uppercase tracking-widest text-white">{title}</span>
          {selected ? (
            <Check size={16} className="shrink-0 text-ignition" />
          ) : (
            <span className="shrink-0 font-sub text-xs font-bold uppercase tracking-widest text-ignition">{price}</span>
          )}
        </span>
        <span className="flex items-center gap-1.5 font-sub text-[11px] font-bold uppercase tracking-widest text-muted">
          {icon}
          {meta}
        </span>
        <span className="font-body text-xs leading-relaxed text-muted">{description}</span>
      </span>
    </button>
  )
}

export default function IllustrationChoice({
  illustrationMode,
  vehicleLocked,
  running,
  canRun,
  isDone,
  revCount,
  studio,
  hasPhoto,
  onGenerate,
  onChooseDesigner,
  onUploadIllustration,
  onSwitchToAi,
  onCancel,
  onReset,
  customersCornerOptIn,
  onCustomersCornerOptInChange,
}: IllustrationChoiceProps) {
  const showModeChoice = !vehicleLocked && illustrationMode === null
  const showAiActions = !vehicleLocked && illustrationMode === 'ai'
  const showDesignerLocked = vehicleLocked && illustrationMode === 'designer'

  return (
    <div className="flex flex-col gap-4">
      {showModeChoice && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <OptionCard
              title="Instant illustration"
              meta="45 to 90 seconds"
              price="Included"
              description="Your illustration in about a minute. Refine it with quick tweaks, then style it."
              art={<InstantArt />}
              icon={<Zap size={12} />}
              selected={false}
              disabled={!canRun}
              onClick={onGenerate}
              highlight={hasPhoto && canRun}
            />
            {studio ? (
              <OptionCard
                title="Upload existing"
                meta="Admin"
                price="Studio"
                description="Use an illustration you already have."
                icon={<Upload size={12} />}
                selected={false}
                disabled={running}
                onClick={onUploadIllustration}
              />
            ) : (
              <OptionCard
                title="Designer illustration"
                meta="2 to 3 days"
                price={`+${formatDesignerIllustrationPrice()}`}
                description={`Hand-finished by our designer from your photo. Optional rush ${formatDesignerPriorityPrice()}, source files ${formatDesignerSourceFilesPrice()}.`}
                art={<DesignerArt />}
                icon={<Clock size={12} />}
                selected={false}
                disabled={!canRun || running}
                onClick={onChooseDesigner}
              />
            )}
          </div>
          {!hasPhoto && (
            <p className={styles.hint}>Upload a photo of your car first.</p>
          )}
        </>
      )}

      {showAiActions && (
        <div className="mt-1.5 flex flex-col gap-2.5">
          <button className={`${styles.btnPrimary} w-full justify-center`} onClick={onGenerate} disabled={!canRun}>
            {running ? 'Creating…' : 'Create my illustration'}
          </button>
          {studio && (
            <button
              type="button"
              className={`${styles.btnSecondaryChoice} w-full justify-center`}
              onClick={onUploadIllustration}
              disabled={running}
            >
              Upload existing
            </button>
          )}
          {running && (
            <button type="button" className={`${styles.btn} w-full justify-center`} onClick={onCancel}>
              Cancel request
            </button>
          )}
          {isDone && revCount > 0 && (
            <button type="button" className={`${styles.btn} w-full justify-center`} onClick={onReset}>
              Start over
            </button>
          )}
        </div>
      )}

      {showDesignerLocked && (
        <div className="flex flex-col items-start gap-3 border border-ignition bg-ignition/10 p-4">
          <p className="flex items-center gap-2 font-sub text-sm font-bold uppercase tracking-widest text-white">
            <Check size={16} className="text-ignition" /> Designer illustration
          </p>
          <p className={styles.hint}>
            Our designer will illustrate your car in 2 to 3 days. Pick a background and any text below, then add to cart.
          </p>
          <button
            type="button"
            className={styles.btnSecondaryChoice}
            onClick={onSwitchToAi}
            disabled={running}
          >
            Switch to Instant
          </button>
        </div>
      )}

      {CUSTOMERS_CORNER_ENABLED && illustrationMode !== null && !studio && (
        <CustomersCornerOptIn
          checked={customersCornerOptIn}
          onChange={onCustomersCornerOptInChange}
        />
      )}
    </div>
  )
}
