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
import { useListingOffer } from '@/hooks/useListingOffer'
import { LISTING_ON_PRODUCT_PAGES } from '@/lib/customersCorner/fees'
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
  action,
  art,
  icon,
  disabled,
  highlight,
  onClick,
}: {
  title: string
  meta: string
  price: string
  description: string
  action: string
  art?: React.ReactNode
  icon: React.ReactNode
  disabled: boolean
  highlight?: boolean
  onClick: () => void
}) {
  return (
    <div
      className={`group relative flex w-full flex-col overflow-hidden border border-border bg-carbon text-left transition ${
        disabled ? 'opacity-60' : 'hover:border-white/40'
      } ${highlight ? 'animate-upload-pulse' : ''}`}
    >
      {art && (
        <div
          className={`aspect-[16/9] w-full overflow-hidden border-b border-border bg-obsidian transition ${
            disabled ? '' : 'group-hover:brightness-110'
          }`}
        >
          {art}
        </div>
      )}
      <div className="flex flex-1 flex-col gap-1.5 p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-sub text-sm font-bold uppercase tracking-widest text-white">{title}</h3>
          <span className="shrink-0 font-sub text-xs font-bold uppercase tracking-widest text-ignition">{price}</span>
        </div>
        <p className="flex items-center gap-1.5 font-sub text-[11px] font-bold uppercase tracking-widest text-muted">
          {icon}
          {meta}
        </p>
        <p className="font-body text-xs leading-relaxed text-muted">{description}</p>
        <div className="mt-auto pt-3">
          <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            aria-label={`${action}: ${title}`}
            className="min-h-[44px] w-full bg-ignition px-4 font-sub text-xs font-bold uppercase tracking-widest text-white transition-colors after:absolute after:inset-0 after:content-[''] group-hover:bg-ignition/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed"
          >
            {action}
          </button>
        </div>
      </div>
    </div>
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
  const optInOffered = CUSTOMERS_CORNER_ENABLED && illustrationMode !== null && !studio
  const listingOffer = useListingOffer(LISTING_ON_PRODUCT_PAGES && optInOffered)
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
              action="Create instantly"
              meta="45 to 90 seconds"
              price="Included"
              description="Your illustration in about a minute. Refine it with quick tweaks, then style it."
              art={<InstantArt />}
              icon={<Zap size={12} />}
              disabled={!canRun}
              onClick={onGenerate}
              highlight={hasPhoto && canRun}
            />
            {studio ? (
              <OptionCard
                title="Upload existing"
                action="Upload artwork"
                meta="Admin"
                price="Studio"
                description="Use an illustration you already have."
                icon={<Upload size={12} />}
                disabled={running}
                onClick={onUploadIllustration}
              />
            ) : (
              <OptionCard
                title="Designer illustration"
                action="Choose designer"
                meta="2 to 3 days"
                price={`+${formatDesignerIllustrationPrice()}`}
                description={`Hand-finished by our designer from your photo. Optional rush ${formatDesignerPriorityPrice()}, source files ${formatDesignerSourceFilesPrice()}.`}
                art={<DesignerArt />}
                icon={<Clock size={12} />}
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
            Our designer will illustrate your car in 2 to 3 days. Add a background, logos and text below, then add to cart.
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

      {optInOffered && !listingOffer && (
        <CustomersCornerOptIn
          checked={customersCornerOptIn}
          onChange={onCustomersCornerOptInChange}
        />
      )}
    </div>
  )
}
