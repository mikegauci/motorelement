'use client'
/* eslint-disable @next/next/no-img-element */

import { useState } from 'react'
import type { PrintZoneCorner, PrintZoneCornerImage } from './types'
import {
  BADGE_CORNER_OPTIONS,
  CORNER_OPTIONS,
  LOGO_CORNER_PRESETS,
  badgePresets,
  cornerBadge,
  getCornerLogoPresetLabel,
  resolveCornerLogoPresetSrc,
  resolveCornerPresetTileColor,
} from './constants'
import styles from './styles'
import SliderRow from './parts/SliderRow'
import CornerIcon from './parts/CornerIcon'

interface LogoPanelProps {
  image: PrintZoneCornerImage
  takenCorner: PrintZoneCorner | null
  suggestedIds: string[]
  garmentColorTitle: string | null
  garmentColorHex: string | null
  disabled: boolean
  onUpload: () => void
  onPick: (presetId: string) => void
  onUpdate: (patch: Partial<PrintZoneCornerImage>) => void
  onRemove: () => void
}

export default function LogoPanel({
  image,
  takenCorner,
  suggestedIds,
  garmentColorTitle,
  garmentColorHex,
  disabled,
  onUpload,
  onPick,
  onUpdate,
  onRemove,
}: LogoPanelProps) {
  const [changing, setChanging] = useState(false)
  const src = image.enabled ? image.src : null
  const tileColor = resolveCornerPresetTileColor(garmentColorTitle, garmentColorHex)
  const tileStyle = tileColor ? { backgroundColor: tileColor } : undefined

  if (!src || changing) {
    const badges = badgePresets(garmentColorTitle)
    const isSuggested = ({ id }: { id: string }) => suggestedIds.includes(id)
    const choices = [
      ...badges.filter(isSuggested),
      ...LOGO_CORNER_PRESETS.map((preset) => ({
        id: preset.id,
        name: preset.label,
        thumbSrc: resolveCornerLogoPresetSrc(preset.id, garmentColorTitle),
      })),
      ...badges.filter((badge) => !isSuggested(badge)),
    ]
    return (
      <>
        <div className={`${styles.presetPicker} !mb-0`}>
          <button
            type="button"
            className={`${styles.presetOption} ${styles.presetOptionNew}`}
            onClick={() => {
              onUpload()
              setChanging(false)
            }}
            disabled={disabled}
          >
            <span className={styles.presetNewLabel} aria-hidden>+</span>
            <span className={styles.presetOptionCaption}>Upload your own</span>
          </button>
          {choices.map((choice) => (
            <button
              key={choice.id}
              type="button"
              aria-pressed={image.presetId === choice.id}
              className={`${styles.presetOption} ${image.presetId === choice.id ? styles.presetOptionActive : ''}`}
              onClick={() => {
                onPick(choice.id)
                setChanging(false)
              }}
              disabled={disabled}
            >
              <span className={styles.presetThumbWrap} style={tileStyle}>
                <img src={choice.thumbSrc} alt="" className={`${styles.presetThumb} !object-contain p-4`} loading="lazy" />
                {isSuggested(choice) && <span className={styles.presetRecommendedBadge}>Suits this artwork</span>}
              </span>
              <span className={styles.presetOptionCaption}>{choice.name}</span>
            </button>
          ))}
        </div>
        {src && (
          <button type="button" className={`${styles.btn} mt-3`} onClick={() => setChanging(false)}>
            Keep the current one
          </button>
        )}
      </>
    )
  }

  const corners = (cornerBadge(image.presetId) ? BADGE_CORNER_OPTIONS : CORNER_OPTIONS).filter(
    (corner) => corner.value !== takenCorner,
  )

  return (
    <div className="flex flex-col gap-4">
      <div className={styles.printZoneImagePreviewRow}>
        <img
          src={src}
          alt={(image.presetId && getCornerLogoPresetLabel(image.presetId)) || 'Your logo'}
          className={styles.printZoneImagePreview}
          style={image.presetId ? tileStyle : undefined}
        />
        <div className={styles.printZoneImageActions}>
          <button type="button" className={styles.btn} onClick={() => setChanging(true)} disabled={disabled}>
            Change
          </button>
          <button type="button" className={styles.btn} onClick={onRemove} disabled={disabled}>
            Remove
          </button>
        </div>
      </div>
      {corners.length > 1 && (
        <div className={`${styles.printZoneCornerGrid} !grid-cols-2`} role="group" aria-label="Logo position">
          {corners.map((corner) => (
            <button
              key={corner.value}
              type="button"
              aria-pressed={image.corner === corner.value}
              className={`${styles.printZoneCornerBtn} gap-2 text-xs font-sub font-bold !text-white ${image.corner === corner.value ? styles.printZoneCornerBtnActive : ''}`}
              onClick={() => onUpdate({ corner: corner.value })}
              disabled={disabled}
            >
              <CornerIcon corner={corner.value} />
              {corner.label}
            </button>
          ))}
        </div>
      )}
      <SliderRow
        label="Size"
        displayValue={`${Math.round(image.sizePct * 100)}%`}
        min={5}
        max={35}
        value={Math.round(image.sizePct * 100)}
        disabled={disabled}
        onNudgeDown={() => onUpdate({ sizePct: image.sizePct - 0.01 })}
        onNudgeUp={() => onUpdate({ sizePct: image.sizePct + 0.01 })}
        onChange={(value) => onUpdate({ sizePct: value / 100 })}
      />
    </div>
  )
}
