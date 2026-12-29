'use client'
/* eslint-disable @next/next/no-img-element */

import { useState, useSyncExternalStore, useMemo, useRef, type KeyboardEvent } from 'react'
import Image from 'next/image'
import type { SavedCustomBackground } from './types'
import {
  BACKGROUND_PRESETS,
  BADGE_PRESET_PREFIX,
  CUSTOM_BACKGROUND_NEW,
  FLAG_PRESETS,
  FLAG_PRESET_PREFIX,
  NO_BACKGROUND_PRESET_URL,
  badgePresets,
  resolveCornerPresetTileColor,
} from './constants'
import styles from './styles'
import ImageUploadZone from './parts/ImageUploadZone'
import ImageLightbox from './parts/ImageLightbox'
import CollapsibleTweak from './parts/CollapsibleTweak'

const PRESET_TABS = [
  { id: 'backgrounds', label: 'Backgrounds', intro: 'Choose a background preset or stay transparent.' },
  { id: 'flags', label: 'Flags', intro: 'Put a flag behind your car.' },
  { id: 'badges', label: 'Badges', intro: 'Put a badge behind your car. For a small one, add a logo or badge below.' },
] as const

const mobileSnapshot = () => window.matchMedia('(max-width: 768px)').matches
function subscribeMobile(notify: () => void) {
  const media = window.matchMedia('(max-width: 768px)')
  media.addEventListener('change', notify)
  return () => media.removeEventListener('change', notify)
}

type PresetTab = (typeof PRESET_TABS)[number]['id']

function tabForPreset(id: string): PresetTab {
  if (id.startsWith(FLAG_PRESET_PREFIX)) return 'flags'
  if (id.startsWith(BADGE_PRESET_PREFIX)) return 'badges'
  return 'backgrounds'
}

interface BackgroundPresetsProps {
  selectedPresetId: string | null
  setSelectedPresetId: (id: string | null) => void
  savedCustomBackgrounds: SavedCustomBackground[]
  backgroundControlsLocked: boolean
  customBackgroundGenerating: boolean
  customBackgroundElapsed: number
  onCancelBackgroundGeneration: () => void
  // Custom background panel
  showCustomPanel: boolean
  customBackgroundImagePreview: string | null
  customBackgroundValue: string
  setCustomBackgroundValue: (v: string) => void
  canGenerateCustomBackground: boolean
  onCustomBackgroundUploadClick: () => void
  onRunCustomBackgroundGeneration: () => void
  customBackgroundError: string
  // Tweak panel
  isCustomSavedSelection: boolean
  selectedCustomBg: SavedCustomBackground | null
  isBackgroundTweakOpen: boolean
  setIsBackgroundTweakOpen: (v: boolean) => void
  backgroundTweakNotes: string
  setBackgroundTweakNotes: (v: string) => void
  customBackgroundRemoving: boolean
  onRunBackgroundTweak: () => void
  // Reset custom panel state callback
  onResetCustomPanel: () => void
  onRemoveCustomImage: () => void
  recommendedPresetIds?: string[]
  recommendedEmblemIds?: string[]
  garmentColorTitle?: string | null
  garmentColorHex?: string | null
}

export default function BackgroundPresets({
  selectedPresetId,
  setSelectedPresetId,
  savedCustomBackgrounds,
  backgroundControlsLocked,
  customBackgroundGenerating,
  customBackgroundElapsed,
  onCancelBackgroundGeneration,
  showCustomPanel,
  customBackgroundImagePreview,
  customBackgroundValue,
  setCustomBackgroundValue,
  canGenerateCustomBackground,
  onCustomBackgroundUploadClick,
  onRunCustomBackgroundGeneration,
  customBackgroundError,
  isCustomSavedSelection,
  selectedCustomBg,
  isBackgroundTweakOpen,
  setIsBackgroundTweakOpen,
  backgroundTweakNotes,
  setBackgroundTweakNotes,
  customBackgroundRemoving,
  onRunBackgroundTweak,
  onResetCustomPanel,
  onRemoveCustomImage,
  recommendedPresetIds = [],
  recommendedEmblemIds = [],
  garmentColorTitle,
  garmentColorHex,
}: BackgroundPresetsProps) {
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null)
  const [showAllPresets, setShowAllPresets] = useState(false)
  const isMobile = useSyncExternalStore(subscribeMobile, mobileSnapshot, () => false)

  const [tab, setTab] = useState<PresetTab>(selectedPresetId ? tabForPreset(selectedPresetId) : 'backgrounds')
  const tabRefs = useRef<Partial<Record<PresetTab, HTMLButtonElement | null>>>({})

  const [lastPreset, setLastPreset] = useState(selectedPresetId)
  if (lastPreset !== selectedPresetId) {
    setLastPreset(selectedPresetId)
    if (selectedPresetId) setTab(tabForPreset(selectedPresetId))
  }

  function openTab(next: PresetTab) {
    setTab(next)
  }

  function handleTabKey(e: KeyboardEvent) {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const index = PRESET_TABS.findIndex((t) => t.id === tab)
    const next = PRESET_TABS[(index + step + PRESET_TABS.length) % PRESET_TABS.length].id
    openTab(next)
    tabRefs.current[next]?.focus()
  }

  const allEmblems = tab === 'flags' ? FLAG_PRESETS : tab === 'badges' ? badgePresets(garmentColorTitle) : []
  const isSuggested = (p: { id: string }) => recommendedEmblemIds.includes(p.id)
  const suggestedEmblem = allEmblems.find(isSuggested)
  const emblems = suggestedEmblem ? [suggestedEmblem, ...allEmblems.filter((p) => !isSuggested(p))] : allEmblems
  const badgeTileColor = tab === 'badges' ? resolveCornerPresetTileColor(garmentColorTitle, garmentColorHex) : null

  const recommendedKey = recommendedPresetIds.join(',')
  const { orderedPresets, recommendedCount } = useMemo(() => {
    const ids = recommendedKey ? recommendedKey.split(',') : []
    const recommended = ids
      .map((id) => BACKGROUND_PRESETS.find((p) => p.id === id))
      .filter((p): p is (typeof BACKGROUND_PRESETS)[number] => !!p)
    return {
      orderedPresets: [...recommended, ...BACKGROUND_PRESETS.filter((p) => !ids.includes(p.id))],
      recommendedCount: recommended.length,
    }
  }, [recommendedKey])
  const recommendedSet = new Set(recommendedPresetIds)

  const presetLimit = isMobile ? 9 : recommendedCount > 7 ? 12 : 7
  const visiblePresets = showAllPresets ? orderedPresets : orderedPresets.slice(0, presetLimit)
  const hasMore = orderedPresets.length > presetLimit

  return (
    <section aria-label="Background presets">
      <div className={styles.presetTabs} role="tablist" aria-label="Background type" onKeyDown={handleTabKey}>
        {PRESET_TABS.map((t) => (
          <button
            key={t.id}
            ref={(el) => {
              tabRefs.current[t.id] = el
            }}
            type="button"
            role="tab"
            id={`preset-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls="preset-tabpanel"
            tabIndex={tab === t.id ? 0 : -1}
            className={`${styles.presetTab} ${tab === t.id ? styles.presetTabActive : ''}`}
            onClick={() => openTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="preset-tabpanel" aria-labelledby={`preset-tab-${tab}`}>
      <p className={styles.presetSectionIntro}>
        {PRESET_TABS.find((t) => t.id === tab)?.intro}
      </p>
      {tab === 'backgrounds' && recommendedCount > 0 && (
        <p className={styles.presetRecommendation} data-testid="preset-recommendation">
          {recommendedCount === 1 ? '1 background suits' : `${recommendedCount} backgrounds suit`} this artwork
        </p>
      )}
      {suggestedEmblem && (
        <p className={styles.presetRecommendation} data-testid="emblem-recommendation">
          {tab === 'flags' ? '1 flag suits' : '1 badge suits'} this artwork
        </p>
      )}
      {customBackgroundGenerating && (
        <div className={styles.backgroundProgress}>
          <div className={styles.spinner} />
          <span>Generating background… {customBackgroundElapsed}s</span>
          <button
            type="button"
            className={styles.btnBackgroundCancel}
            onClick={onCancelBackgroundGeneration}
          >
            Cancel request
          </button>
        </div>
      )}
      <div className={styles.presetPicker}>
        <button
          type="button"
          className={`${styles.presetOption} ${selectedPresetId === null ? styles.presetOptionActive : ''}`}
          onClick={() => setSelectedPresetId(null)}
          disabled={backgroundControlsLocked}
        >
          <span className={styles.presetThumbWrap}>
            <img
              src={NO_BACKGROUND_PRESET_URL}
              alt=""
              className={`${styles.presetThumb} !object-contain p-4`}
            />
          </span>
          <span className={styles.presetOptionCaption}>No background</span>
        </button>
        {emblems.map((p) => (
          <button
            key={p.id}
            type="button"
            className={`${styles.presetOption} ${selectedPresetId === p.id ? styles.presetOptionActive : ''}`}
            onClick={() => setSelectedPresetId(p.id)}
            aria-pressed={selectedPresetId === p.id}
            disabled={backgroundControlsLocked}
          >
            <span
              className={styles.presetThumbWrap}
              style={badgeTileColor ? { backgroundColor: badgeTileColor } : undefined}
            >
              <img
                src={p.thumbSrc}
                alt=""
                className={`${styles.presetThumb} !object-contain ${tab === 'badges' ? 'p-4' : 'p-2'}`}
                loading="lazy"
              />
              {isSuggested(p) && <span className={styles.presetRecommendedBadge}>Suits this artwork</span>}
            </span>
            <span className={styles.presetOptionCaption}>{p.name}</span>
          </button>
        ))}
        {tab === 'backgrounds' && (
        <>
        {visiblePresets.map((p, i) => (
          <button
            key={p.id}
            type="button"
            className={`${styles.presetOption} ${selectedPresetId === p.id ? styles.presetOptionActive : ''}`}
            onClick={() => setSelectedPresetId(p.id)}
            disabled={backgroundControlsLocked}
          >
            <span className={styles.presetThumbWrap}>
              <Image src={p.src} alt={p.name} width={210} height={210} className={styles.presetThumb} loading={i < 4 ? 'eager' : 'lazy'} />
              {recommendedSet.has(p.id) && (
                <span className={styles.presetRecommendedBadge}>Suits this artwork</span>
              )}
            </span>
            <span className={styles.presetOptionCaption}>{p.name}</span>
          </button>
        ))}
        {hasMore && !showAllPresets && (
          <button
            type="button"
            className={`${styles.presetOption} ${styles.presetOptionNew}`}
            onClick={() => setShowAllPresets(true)}
          >
            <span className={styles.presetNoneLabel}>+{BACKGROUND_PRESETS.length - presetLimit}</span>
            <span className={styles.presetOptionCaption}>Show all</span>
          </button>
        )}
        {savedCustomBackgrounds.map((bg) => (
          <button
            key={bg.id}
            type="button"
            className={`${styles.presetOption} ${selectedPresetId === bg.id ? styles.presetOptionActive : ''}`}
            onClick={() => setSelectedPresetId(bg.id)}
            disabled={backgroundControlsLocked}
          >
            <span className={styles.presetThumbWrap}>
              <img src={bg.thumbUrl || bg.resultUrl} alt="" className={styles.presetThumb} loading="lazy" />
            </span>
            <span className={styles.presetOptionCaption}>{bg.label}</span>
          </button>
        ))}
        <button
          type="button"
          className={`${styles.presetOption} ${styles.presetOptionNew} ${selectedPresetId === CUSTOM_BACKGROUND_NEW ? styles.presetOptionActive : ''}`}
          onClick={onResetCustomPanel}
          disabled={backgroundControlsLocked}
        >
          <span className={styles.presetNewLabel}>+</span>
          <span className={styles.presetOptionCaption}>Custom background</span>
        </button>
        </>
        )}
      </div>

      {tab === 'backgrounds' && showCustomPanel && (
        <div className={styles.customBackgroundPanel}>
          <div className={styles.setupBlock}>
            <label className={styles.label}>Attach image for background reference (optional)</label>
            <ImageUploadZone
              imagePreview={customBackgroundImagePreview}
              placeholder="Click to upload JPG or PNG"
              altText="Custom background preview"
              locked={backgroundControlsLocked}
              onUploadClick={onCustomBackgroundUploadClick}
              onViewImage={setLightboxSrc}
              onReplaceImage={onCustomBackgroundUploadClick}
              onRemoveImage={onRemoveCustomImage}
            />
          </div>
          <div className={styles.setupBlock}>
            <label className={styles.label}>Describe location and theme</label>
            <input
              className={styles.input}
              type="text"
              placeholder="e.g. Tokyo city lights at sunset"
              value={customBackgroundValue}
              onChange={(e) => setCustomBackgroundValue(e.target.value)}
              disabled={backgroundControlsLocked}
            />
          </div>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.btnPrimary}
              onClick={onRunCustomBackgroundGeneration}
              disabled={!canGenerateCustomBackground}
            >
              {customBackgroundGenerating ? 'Generating background…' : 'Generate custom background'}
            </button>
          </div>
          {customBackgroundError && (
            <p className={styles.customBackgroundError}>{customBackgroundError}</p>
          )}
        </div>
      )}

      {tab === 'backgrounds' && isCustomSavedSelection && selectedCustomBg && (
        <div className={styles.customBackgroundPanel}>
          <CollapsibleTweak
            label="Refine the background"
            isOpen={isBackgroundTweakOpen}
            onToggle={() => setIsBackgroundTweakOpen(!isBackgroundTweakOpen)}
            disabled={backgroundControlsLocked}
          >
            <div className={styles.setupBlock}>
              <textarea
                className={styles.textarea}
                rows={3}
                placeholder="Describe any changes you want to make to the background."
                value={backgroundTweakNotes}
                onChange={(e) => setBackgroundTweakNotes(e.target.value)}
                disabled={backgroundControlsLocked}
              />
            </div>
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.btnPrimary}
                onClick={onRunBackgroundTweak}
                disabled={!backgroundTweakNotes.trim() || customBackgroundGenerating || customBackgroundRemoving}
              >
                {customBackgroundGenerating ? 'Generating…' : 'Tweak background'}
              </button>
            </div>
            {customBackgroundError && (
              <p className={styles.customBackgroundError}>{customBackgroundError}</p>
            )}
          </CollapsibleTweak>
        </div>
      )}

      </div>

      <ImageLightbox src={lightboxSrc} alt="Full background preview" onClose={() => setLightboxSrc(null)} />
    </section>
  )
}
