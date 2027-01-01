'use client'
/* eslint-disable @next/next/no-img-element */

import { useRef, useState } from 'react'
import { ArrowLeftRight } from 'lucide-react'
import styles from './styles'
import VehicleInputForm from './VehicleInputForm'
import CollapsibleTweak from './parts/CollapsibleTweak'
import CornerPicker from './parts/CornerPicker'
import SliderRow from './parts/SliderRow'
import { CHEST_SIZE_RANGE } from './chestLayer'
import type { TiltControls } from './gestures'
import type { PrintZoneCorner } from './types'
import { MAX_CAR_ROTATION } from '@/lib/shop/carRotation'
import { compressImageDataUrl, fetchUrlAsDataUrl, readFileAsDataUrl } from './helpers'
import type { SecondCar } from '@/hooks/useSecondCar'

interface SecondCarPanelProps {
  second: SecondCar
  smallCarTilt: TiltControls
  firstCarUrl: string | null
  studio: boolean
  designer: boolean
  onSwap: () => void
  onContinueWithOne: () => void
  onShowFront: () => void
  onMoveSmallCar: (corner: PrintZoneCorner) => void
}

const LINK = 'text-left text-xs text-muted underline underline-offset-2 transition-colors hover:text-white disabled:opacity-50'

interface CarSlotProps {
  label: string
  url: string | null
  photo: string | null
  running: boolean
  onUpload: () => void
}

function CarSlot({ label, url, photo, running, onUpload }: CarSlotProps) {
  if (!url) {
    return (
      <button
        type="button"
        onClick={onUpload}
        disabled={running}
        aria-label={`${photo ? 'Change' : 'Upload'} the ${label.toLowerCase()} photo`}
        className="flex min-w-0 flex-1 items-center gap-3 border border-dashed border-ignition/60 bg-carbon p-2 text-left transition-colors hover:border-ignition hover:bg-white/5 disabled:cursor-wait"
      >
        {photo ? (
          <img src={photo} alt="" className="h-14 w-14 shrink-0 object-cover" />
        ) : (
          <span className="flex h-14 w-14 shrink-0 items-center justify-center bg-ignition/10 text-2xl text-ignition" aria-hidden>
            +
          </span>
        )}
        <span className="min-w-0">
          <span className="block font-sub text-[11px] font-bold uppercase tracking-widest text-white">{label}</span>
          <span className="block text-xs text-muted">
            {running ? 'Creating…' : photo ? 'Photo added. Tap to change' : 'Tap to upload a photo'}
          </span>
        </span>
      </button>
    )
  }
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3 border border-border bg-carbon p-2">
      <img src={url} alt="" className="h-14 w-14 shrink-0 bg-obsidian object-contain" />
      <span className="min-w-0">
        <span className="block font-sub text-[11px] font-bold uppercase tracking-widest text-white">{label}</span>
        <span className="block text-xs text-muted">Ready</span>
      </span>
    </div>
  )
}

export default function SecondCarPanel({
  second,
  smallCarTilt,
  firstCarUrl,
  studio,
  designer,
  onSwap,
  onContinueWithOne,
  onShowFront,
  onMoveSmallCar,
}: SecondCarPanelProps) {
  const fileRef = useRef<HTMLInputElement>(null)
  const createRef = useRef<HTMLDivElement>(null)
  const [tweakOpen, setTweakOpen] = useState(false)
  const { gen, firstOnChest, carUrl } = second
  const error = gen.status.startsWith('error:') ? gen.status.slice('error:'.length) : null
  const cutoutFailed = !carUrl && !gen.running && gen.revisions.length > 0
  const ready = !!carUrl
  const secondUrl = designer && !second.sameAsFirst ? second.photo : designer ? firstCarUrl : carUrl
  const secondThumb = ready ? secondUrl : null
  const chestUrl = firstOnChest ? firstCarUrl : secondThumb
  const backUrl = firstOnChest ? secondThumb : firstCarUrl

  async function acceptPhoto(dataUrl: string) {
    const photo = await compressImageDataUrl(dataUrl).catch(() => dataUrl)
    if (designer) second.replacePhoto(photo)
    else second.setPhoto(photo)
  }

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (cutoutFailed) replacePhoto()
    readFileAsDataUrl(file, async (dataUrl) => {
      await acceptPhoto(dataUrl)
      if (designer) return
      requestAnimationFrame(() => createRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
    })
  }

  function replacePhoto() {
    second.clearCar()
    setTweakOpen(false)
  }

  const slotUpload = {
    photo: second.photo,
    running: gen.running,
    onUpload: () => fileRef.current?.click(),
  }

  return (
    <section className="border border-border bg-obsidian p-4" aria-label="Second car">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <CarSlot label="Front corner" url={chestUrl} {...slotUpload} />
        <button
          type="button"
          onClick={onSwap}
          disabled={!ready || gen.running || second.sameAsFirst}
          className="flex h-10 shrink-0 items-center justify-center gap-2 border border-border bg-carbon px-3 font-sub text-xs font-bold uppercase tracking-widest text-white transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-35"
        >
          <ArrowLeftRight size={14} aria-hidden />
          Swap
        </button>
        <CarSlot label="Large back" url={backUrl} {...slotUpload} />
      </div>

      {(!ready || (designer && !second.sameAsFirst)) && (
        <div className="mt-5">
          <h3 className="font-heading text-lg text-white">{ready ? 'Your second photo' : 'Add your second photo'}</h3>
          <p className="mb-4 mt-1 text-sm text-muted">
            {firstOnChest
              ? 'Your first car moves to the front corner. This one prints large on the back.'
              : 'Your first car stays large on the back. This one goes on the front corner.'}{' '}
            Try a rear shot, another angle, or a different car.
          </p>
          <VehicleInputForm
            notesId="second-car-notes"
            customerNotes={second.notes}
            setCustomerNotes={second.setNotes}
            carImagePreview={second.photo}
            vehicleLocked={second.locked && !designer}
            running={gen.running}
            illustrationMode={designer ? 'designer' : 'ai'}
            studio={studio}
            onUploadClick={() => fileRef.current?.click()}
            onRemoveCarImage={() => second.setPhoto(null)}
            onLoadImageUrl={async (url) => acceptPhoto(await fetchUrlAsDataUrl(url))}
          />
          {!designer && (error || cutoutFailed) && (
            <p className="mb-3 text-sm text-redline" role="alert">
              {error ?? 'We could not cut this car out of its background. Try another photo.'}
            </p>
          )}
          {!designer && (
            <div ref={createRef} className="flex flex-wrap items-center gap-2.5">
              {cutoutFailed ? (
                <button type="button" className={styles.btnPrimary} onClick={replacePhoto}>
                  Try another photo
                </button>
              ) : (
                <button
                  type="button"
                  className={styles.btnPrimary}
                  onClick={gen.runGeneration}
                  disabled={!second.photo || gen.running}
                >
                  {gen.running ? 'Creating…' : 'Create second illustration'}
                </button>
              )}
              {gen.running && (
                <button type="button" className={styles.btn} onClick={gen.cancelCarGeneration}>
                  Cancel request
                </button>
              )}
            </div>
          )}
          {!ready && !gen.running && (
            <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
              <button type="button" className={LINK} onClick={() => second.setSameAsFirst(true)}>
                Use the same car on both sides
              </button>
              <button type="button" className={LINK} onClick={onContinueWithOne}>
                Continue with one car
              </button>
            </div>
          )}
        </div>
      )}

      {ready && (
        <>
          <div className="mt-5" onPointerDown={onShowFront}>
            <p className={styles.compositeLabel}>Front corner car</p>
            <div className="mb-3">
              <CornerPicker
                label="Front car position"
                corner={second.chestCorner}
                onPick={(corner) => {
                  onShowFront()
                  onMoveSmallCar(corner)
                }}
              />
            </div>
            <SliderRow
              label="Front car size"
              displayValue={`${Math.round(second.chestSizePct * 100)}%`}
              min={CHEST_SIZE_RANGE.min * 100}
              max={CHEST_SIZE_RANGE.max * 100}
              value={Math.round(second.chestSizePct * 100)}
              onNudgeDown={() => second.setChestSizePct(second.chestSizePct - 0.01)}
              onNudgeUp={() => second.setChestSizePct(second.chestSizePct + 0.01)}
              onChange={(value) => second.setChestSizePct(value / 100)}
            />
            {!designer && (
              <SliderRow
                label="Front car tilt"
                displayValue={`${smallCarTilt.degrees}°`}
                min={-MAX_CAR_ROTATION}
                max={MAX_CAR_ROTATION}
                value={smallCarTilt.degrees}
                nudgeDownDisabled={smallCarTilt.degrees <= -MAX_CAR_ROTATION}
                nudgeUpDisabled={smallCarTilt.degrees >= MAX_CAR_ROTATION}
                onNudgeDown={() => smallCarTilt.set(smallCarTilt.degrees - 1)}
                onNudgeUp={() => smallCarTilt.set(smallCarTilt.degrees + 1)}
                onChange={smallCarTilt.set}
              />
            )}
          </div>

          {second.sameAsFirst ? (
            <button type="button" className={`${LINK} mt-4`} onClick={() => second.setSameAsFirst(false)}>
              Add a different photo instead
            </button>
          ) : !designer && (
            <div className="mt-5">
              {gen.revisions.length > 1 && (
                <div className={styles.tweakHistoryRow}>
                  {gen.revisions.map((rev, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className={`${styles.tweakHistoryItem} ${gen.viewIndex === idx ? styles.tweakHistoryItemActive : ''}`}
                      onClick={() => gen.setViewIndex(idx)}
                      disabled={gen.running}
                      title={rev.label}
                    >
                      <img src={rev.url} alt={rev.label} className={styles.tweakHistoryThumb} />
                      <span className={styles.tweakHistoryLabel}>{rev.label}</span>
                    </button>
                  ))}
                </div>
              )}
              <CollapsibleTweak
                label="Refine or fix the second car"
                isOpen={tweakOpen}
                onToggle={() => setTweakOpen((open) => !open)}
              >
                <textarea
                  className={`${styles.textarea} mt-2`}
                  rows={3}
                  aria-label="What to change on the second car"
                  placeholder="Add more detail, or fix any issues with the illustration."
                  value={second.tweakNotes}
                  onChange={(e) => second.setTweakNotes(e.target.value)}
                />
                <div className={`${styles.tweakPanelActions} mt-2`}>
                  <button
                    type="button"
                    className={styles.btnPrimary}
                    onClick={gen.runGeneration}
                    disabled={!second.photo || !second.tweakNotes.trim() || gen.running}
                  >
                    {gen.running ? 'Generating…' : 'Tweak'}
                  </button>
                  {gen.running && (
                    <button type="button" className={styles.btn} onClick={gen.cancelCarGeneration}>
                      Cancel request
                    </button>
                  )}
                </div>
                {error && (
                  <p className="mt-2 text-sm text-redline" role="alert">{error}</p>
                )}
              </CollapsibleTweak>
              <button type="button" className={`${LINK} mt-3`} onClick={replacePhoto} disabled={gen.running}>
                Use a different photo
              </button>
            </div>
          )}
          <button type="button" className={`${LINK} mt-3 block`} onClick={onContinueWithOne} disabled={gen.running}>
            Go back to one car
          </button>
        </>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        aria-label="Upload your second photo"
        className="hidden"
        onChange={handleFile}
      />
    </section>
  )
}
