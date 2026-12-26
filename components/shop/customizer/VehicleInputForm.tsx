'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import styles from './styles'
import ImageUploadZone from './parts/ImageUploadZone'
import ImageLightbox from './parts/ImageLightbox'
import PhotoTips from '@/components/shop/product/PhotoTips'
import ProductHelpLink from '@/components/shop/product/ProductHelpLink'
import type { IllustrationMode } from './CustomizerContext'

const StudioLibraryButton = dynamic(() => import('@/components/admin/carLibrary/StudioLibraryButton'))

interface VehicleInputFormProps {
  notesId?: string
  customerNotes: string
  setCustomerNotes: (v: string) => void
  carImagePreview: string | null
  vehicleLocked: boolean
  running: boolean
  illustrationMode: IllustrationMode
  studio: boolean
  onUploadClick: () => void
  onRemoveCarImage: () => void
  onLoadImageUrl: (url: string) => Promise<void>
}

export default function VehicleInputForm({
  notesId = 'customer-notes',
  customerNotes,
  setCustomerNotes,
  carImagePreview,
  vehicleLocked,
  running,
  illustrationMode,
  studio,
  onUploadClick,
  onRemoveCarImage,
  onLoadImageUrl,
}: VehicleInputFormProps) {
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null)
  const [imageUrl, setImageUrl] = useState('')
  const [urlLoading, setUrlLoading] = useState(false)
  const [urlError, setUrlError] = useState<string | null>(null)
  const urlDisabled = vehicleLocked || running || urlLoading

  async function handleLoadUrl() {
    setUrlError(null)
    setUrlLoading(true)
    try {
      await onLoadImageUrl(imageUrl)
    } catch (err) {
      setUrlError((err as Error).message || 'Failed to load image from URL')
    } finally {
      setUrlLoading(false)
    }
  }

  return (
    <div className={styles.setup}>
      <div className={styles.setupBlock}>
        <ImageUploadZone
          imagePreview={carImagePreview}
          placeholder="Upload a photo of your car"
          altText="Car preview"
          locked={vehicleLocked}
          processing={running}
          highlight
          onUploadClick={onUploadClick}
          onViewImage={setLightboxSrc}
          onReplaceImage={onUploadClick}
          onRemoveImage={onRemoveCarImage}
        />
        {!carImagePreview && !studio && <PhotoTips />}
        {!vehicleLocked && !studio && (
          <p className="mt-3 text-xs text-muted">
            Not sure your photo will work? <ProductHelpLink topic="photo">Need help?</ProductHelpLink>
          </p>
        )}
        {studio && !vehicleLocked && (
          <div className="mt-3 flex flex-col gap-1.5">
            <StudioLibraryButton disabled={urlDisabled} onLoadImageUrl={onLoadImageUrl} />
            <label className={`${styles.label} mt-2`}>Or paste image URL</label>
            <div className="flex gap-2 items-stretch">
              <input
                type="url"
                className={styles.input}
                placeholder="https://…"
                value={imageUrl}
                onChange={(e) => {
                  setImageUrl(e.target.value)
                  if (urlError) setUrlError(null)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    if (imageUrl.trim() && !urlDisabled) void handleLoadUrl()
                  }
                }}
                disabled={urlDisabled}
              />
              <button
                type="button"
                className={styles.btnSecondaryChoice}
                onClick={handleLoadUrl}
                disabled={urlDisabled || !imageUrl.trim()}
              >
                {urlLoading ? 'Loading…' : 'Load'}
              </button>
            </div>
            {urlError && (
              <p className="text-xs text-ignition m-0" role="alert">
                {urlError}
              </p>
            )}
          </div>
        )}
      </div>

      <ImageLightbox src={lightboxSrc} alt="Full car preview" onClose={() => setLightboxSrc(null)} />

      <div className={styles.vehicleFields}>
        <div className={styles.setupBlock}>
          <label htmlFor={notesId} className={styles.label}>Notes for your illustration (optional)</label>
          <textarea
            id={notesId}
            className={styles.textarea}
            rows={4}
            placeholder="e.g. lower the car, remove the plate, bronze wheels"
            value={customerNotes}
            onChange={(e) => setCustomerNotes(e.target.value)}
            disabled={vehicleLocked && illustrationMode !== 'designer'}
          />
          <p className={styles.hint}>Tell us anything the photo doesn&apos;t show, or what to change.</p>
        </div>
      </div>
    </div>
  )
}
