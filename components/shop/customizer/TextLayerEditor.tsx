'use client'

import Image from 'next/image'
import { useEffect, useState } from 'react'
import type { TextLayer, FontOption, PrintZoneCorner, PrintZoneCornerImage } from './types'
import styles from './styles'
import SliderRow from './parts/SliderRow'
import CornerIcon from './parts/CornerIcon'
import CornerLogoPresetPicker from './parts/CornerLogoPresetPicker'
import ImageLightbox from './parts/ImageLightbox'
import { BADGE_CORNER_OPTIONS, CORNER_OPTIONS, getCornerLogoPresetLabel, resolveCornerPresetTileColor } from './constants'
import { useCustomizer } from './CustomizerContext'

interface TextLayerEditorProps {
  textLayers: TextLayer[]
  selectedTextLayerId: string | null
  setSelectedTextLayerId: (id: string | null) => void
  selectedTextLayer: TextLayer | null
  availableFontOptions: FontOption[]
  backgroundControlsLocked: boolean
  onAddTextLayer: () => void
  onUpdateTextLayer: (layerId: string, patch: Partial<TextLayer>) => void
  onRemoveTextLayer: (layerId: string) => void
  onMoveTextLayer: (layerId: string, direction: number) => void
  onNudgeTextFontSize: (layerId: string, delta: number) => void
  getPrintZoneCornerPosition: (corner: PrintZoneCorner) => { xPct: number; yPct: number } | null
  printZoneCornerImage: PrintZoneCornerImage
  onUpdatePrintZoneCornerImage: (patch: Partial<PrintZoneCornerImage>) => void
  onUploadCornerImage: () => void
  onRemoveCornerImage: () => void
  garmentColorTitle: string | null
  onApplyCornerPreset: (presetId: string) => void
  designerMode?: boolean
  takenLogoCorner?: PrintZoneCorner | null
}

export default function TextLayerEditor({
  textLayers,
  selectedTextLayerId,
  selectedTextLayer,
  availableFontOptions,
  backgroundControlsLocked,
  onAddTextLayer,
  onUpdateTextLayer,
  onRemoveTextLayer,
  onMoveTextLayer,
  onNudgeTextFontSize,
  getPrintZoneCornerPosition,
  printZoneCornerImage,
  onUpdatePrintZoneCornerImage,
  onUploadCornerImage,
  onRemoveCornerImage,
  garmentColorTitle,
  onApplyCornerPreset,
  setSelectedTextLayerId,
  designerMode = false,
  takenLogoCorner = null,
}: TextLayerEditorProps) {
  const { artworkSide, textPlacement, setMockupViewSide, selectedColorHex, twoCar } = useCustomizer()
  const [presetPreviewOpen, setPresetPreviewOpen] = useState(false)
  const presetTileColor = resolveCornerPresetTileColor(garmentColorTitle, selectedColorHex)
  const cornerPresetLabel = printZoneCornerImage.presetId
    ? getCornerLogoPresetLabel(printZoneCornerImage.presetId)
    : null

  useEffect(() => {
    if (!selectedTextLayer) return
    if (selectedTextLayer.text !== 'Add text') return
    onUpdateTextLayer(selectedTextLayer.id, { text: '' })
  }, [selectedTextLayer, onUpdateTextLayer])

  function showTextSide() {
    setMockupViewSide(
      textPlacement === 'opposite'
        ? (artworkSide === 'front' ? 'back' : 'front')
        : artworkSide
    )
  }

  function setPrintZoneCorner(layer: TextLayer, corner: PrintZoneCorner) {
    const position = getPrintZoneCornerPosition(corner)
    onUpdateTextLayer(layer.id, {
      printZoneCorner: corner,
      ...(position ?? {}),
    })
  }

  function togglePrintZoneCorner(layer: TextLayer) {
    const enabled = !layer.printZoneCorner
    if (!enabled) {
      onUpdateTextLayer(layer.id, {
        printZoneCorner: null,
        xPct: layer.printZonePreviousXPct ?? 0.5,
        yPct: layer.printZonePreviousYPct ?? 0.2,
        printZonePreviousXPct: undefined,
        printZonePreviousYPct: undefined,
      })
      return
    }
    const corner = layer.printZoneCorner ?? 'top-right'
    const position = getPrintZoneCornerPosition(corner)
    onUpdateTextLayer(layer.id, {
      printZoneCorner: corner,
      printZonePreviousXPct: layer.xPct,
      printZonePreviousYPct: layer.yPct,
      ...(position ?? {}),
    })
  }

  function setCornerImageCorner(corner: PrintZoneCorner) {
    onUpdatePrintZoneCornerImage({ corner })
  }

  const showCornerImageStandalone =
    !selectedTextLayer && printZoneCornerImage.enabled

  function cornerImageSection() {
    return (
          <div
            className={styles.setupBlock}
            onPointerDown={twoCar ? (e) => {
              e.stopPropagation()
              setMockupViewSide('front')
            } : undefined}
          >
            <button
              type="button"
              className={`${styles.printZoneCheckboxLabel} ${printZoneCornerImage.enabled ? styles.printZoneCheckboxLabelActive : ''}`}
              onClick={() => onUpdatePrintZoneCornerImage({ enabled: !printZoneCornerImage.enabled })}
              disabled={backgroundControlsLocked}
            >
              <input
                type="checkbox"
                className={styles.printZoneCheckbox}
                checked={printZoneCornerImage.enabled}
                readOnly
                tabIndex={-1}
              />
              <span>{twoCar ? 'Add logo on the front?' : 'Add image in corner?'}</span>
            </button>
            {printZoneCornerImage.enabled && (
              <>
                {printZoneCornerImage.side === 'front' && !twoCar && (
                  <p className={styles.hint}>This badge prints on the front.</p>
                )}
                {printZoneCornerImage.src ? (
                  <div className={styles.printZoneImagePreviewRow}>
                    {printZoneCornerImage.presetId ? (
                      <button
                        type="button"
                        className={styles.printZoneImagePreviewButton}
                        onClick={() => setPresetPreviewOpen(true)}
                        aria-label={`Enlarge ${cornerPresetLabel ?? 'preset'} logo preview`}
                        aria-haspopup="dialog"
                      >
                        <Image
                          src={printZoneCornerImage.src}
                          alt=""
                          width={64}
                          height={64}
                          unoptimized
                          className={styles.printZoneImagePreview}
                          style={presetTileColor ? { backgroundColor: presetTileColor } : undefined}
                        />
                      </button>
                    ) : (
                      <Image
                        src={printZoneCornerImage.src}
                        alt="Corner image"
                        width={64}
                        height={64}
                        unoptimized
                        className={styles.printZoneImagePreview}
                      />
                    )}
                    <div className={styles.printZoneImageActions}>
                      {printZoneCornerImage.presetId ? (
                        <CornerLogoPresetPicker
                          disabled={backgroundControlsLocked}
                          garmentColorTitle={garmentColorTitle}
                          tileColor={presetTileColor}
                          onSelect={onApplyCornerPreset}
                          buttonLabel="Replace preset"
                          buttonClassName={styles.btn}
                          wrapperClassName="relative"
                        />
                      ) : (
                        <button
                          type="button"
                          className={styles.btn}
                          onClick={onUploadCornerImage}
                          disabled={backgroundControlsLocked}
                        >
                          Replace image
                        </button>
                      )}
                      <button
                        type="button"
                        className={styles.btn}
                        onClick={onRemoveCornerImage}
                        disabled={backgroundControlsLocked}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className={`${styles.printZoneImageUpload} flex-1 min-w-0`}
                      onClick={onUploadCornerImage}
                      disabled={backgroundControlsLocked}
                    >
                      Upload corner image
                    </button>
                    <CornerLogoPresetPicker
                      disabled={backgroundControlsLocked}
                      garmentColorTitle={garmentColorTitle}
                      tileColor={presetTileColor}
                      onSelect={onApplyCornerPreset}
                    />
                  </div>
                )}
                {printZoneCornerImage.src && (
                  <>
                    <div className={styles.printZoneCornerGrid}>
                      {(printZoneCornerImage.side === 'front' ? BADGE_CORNER_OPTIONS : CORNER_OPTIONS).filter((corner) => corner.value !== takenLogoCorner).map((corner) => (
                        <button
                          key={corner.value}
                          type="button"
                          className={`${styles.printZoneCornerBtn} ${printZoneCornerImage.corner === corner.value ? styles.printZoneCornerBtnActive : ''}`}
                          onClick={() => setCornerImageCorner(corner.value)}
                          disabled={backgroundControlsLocked}
                          aria-label={corner.label}
                          title={corner.label}
                        >
                          <CornerIcon corner={corner.value} />
                        </button>
                      ))}
                    </div>
                    {!designerMode && (
                      <SliderRow
                        label="Image size"
                        displayValue={`${Math.round(printZoneCornerImage.sizePct * 100)}%`}
                        min={5}
                        max={35}
                        value={Math.round(printZoneCornerImage.sizePct * 100)}
                        disabled={backgroundControlsLocked}
                        onNudgeDown={() => onUpdatePrintZoneCornerImage({ sizePct: printZoneCornerImage.sizePct - 0.01 })}
                        onNudgeUp={() => onUpdatePrintZoneCornerImage({ sizePct: printZoneCornerImage.sizePct + 0.01 })}
                        onChange={(v) => onUpdatePrintZoneCornerImage({ sizePct: v / 100 })}
                      />
                    )}
                  </>
                )}
              </>
            )}
            <ImageLightbox
              src={presetPreviewOpen && printZoneCornerImage.enabled && printZoneCornerImage.presetId ? printZoneCornerImage.src : null}
              alt={`${cornerPresetLabel ?? 'Preset'} logo preview`}
              panelColor={presetTileColor}
              onClose={() => setPresetPreviewOpen(false)}
            />
          </div>
    )
  }

  return (
    <div
      className={styles.textOverlayBlock}
      onPointerDown={showTextSide}
    >
      {!designerMode && (
        <div className={styles.textOverlayHeader}>
          <p className={`${styles.compositeLabel} !mb-0`}>Text overlays</p>
          <button
            type="button"
            className={styles.btn}
            onClick={onAddTextLayer}
            disabled={backgroundControlsLocked}
          >
            + Add text layer
          </button>
        </div>
      )}
      {!showCornerImageStandalone && textLayers.length === 0 ? (
        <p className={styles.textOverlayEmpty}>No text layers yet.</p>
      ) : !showCornerImageStandalone && !designerMode ? (
        <div className={styles.textLayerList}>
          {textLayers.map((layer, idx) => (
            <div
              key={layer.id}
              className={`${styles.textLayerRow} ${
                selectedTextLayerId === layer.id ? styles.textLayerRowActive : ''
              }`}
              onClick={() => setSelectedTextLayerId(layer.id)}
            >
              <span className={styles.textLayerName}>
                {idx + 1}. {layer.text.trim() || 'Untitled text'}
              </span>
              <div className={styles.textLayerActions}>
                <button
                  type="button"
                  className={styles.compositeNudgeBtn}
                  onClick={(e) => { e.stopPropagation(); onMoveTextLayer(layer.id, -1) }}
                  disabled={idx === 0 || backgroundControlsLocked}
                  aria-label="Move layer up"
                >
                  ↑
                </button>
                <button
                  type="button"
                  className={styles.compositeNudgeBtn}
                  onClick={(e) => { e.stopPropagation(); onMoveTextLayer(layer.id, 1) }}
                  disabled={idx === textLayers.length - 1 || backgroundControlsLocked}
                  aria-label="Move layer down"
                >
                  ↓
                </button>
                <button
                  type="button"
                  className={styles.compositeNudgeBtn}
                  onClick={(e) => { e.stopPropagation(); onRemoveTextLayer(layer.id) }}
                  disabled={backgroundControlsLocked}
                  aria-label="Delete layer"
                >
                  ×
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}
      {selectedTextLayer && (
        <div className={styles.textLayerEditor}>
          <div className={styles.setupBlock}>
            {!designerMode && <label className={styles.label}>Text</label>}
            <input
              className={styles.input}
              type="text"
              value={selectedTextLayer.text === 'Add text' ? '' : selectedTextLayer.text}
              onChange={(e) => onUpdateTextLayer(selectedTextLayer.id, { text: e.target.value })}
              disabled={backgroundControlsLocked}
              placeholder="Add Your Text Here"
            />
          </div>
          {!designerMode && (
            <>
              <div className={styles.textLayerTextFontRow}>
                <div className={styles.setupBlock}>
                  <label className={styles.label}>Font style</label>
                  <select
                    className={styles.input}
                    value={selectedTextLayer.fontFamily}
                    onChange={(e) => onUpdateTextLayer(selectedTextLayer.id, { fontFamily: e.target.value })}
                    disabled={backgroundControlsLocked}
                  >
                    {availableFontOptions.map((font) => (
                      <option key={font.value} value={font.value}>
                        {font.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className={styles.textLayerColorStyleRow}>
                <div className={styles.setupBlock}>
                  <label className={styles.label}>Color</label>
                  <input
                    className={styles.colorInput}
                    type="color"
                    value={selectedTextLayer.color}
                    onChange={(e) => onUpdateTextLayer(selectedTextLayer.id, { color: e.target.value })}
                    disabled={backgroundControlsLocked}
                  />
                </div>
                <div className={styles.shadowSwatchGroup}>
                  <label className={styles.label}>Format</label>
                  <div className={styles.styleToggleGroup}>
                    <button
                      type="button"
                      className={`${styles.styleToggle} ${selectedTextLayer.bold ? styles.styleToggleActive : ''}`}
                      onClick={() => onUpdateTextLayer(selectedTextLayer.id, { bold: !selectedTextLayer.bold })}
                      disabled={backgroundControlsLocked}
                      title="Bold"
                    >
                      <span className={styles.styleToggleBold}>B</span>
                    </button>
                    <button
                      type="button"
                      className={`${styles.styleToggle} ${selectedTextLayer.italic ? styles.styleToggleActive : ''}`}
                      onClick={() => onUpdateTextLayer(selectedTextLayer.id, { italic: !selectedTextLayer.italic })}
                      disabled={backgroundControlsLocked}
                      title="Italic"
                    >
                      <span className={styles.styleToggleItalic}>I</span>
                    </button>
                    <button
                      type="button"
                      className={`${styles.styleToggle} ${selectedTextLayer.underline ? styles.styleToggleActive : ''}`}
                      onClick={() => onUpdateTextLayer(selectedTextLayer.id, { underline: !selectedTextLayer.underline })}
                      disabled={backgroundControlsLocked}
                      title="Underline"
                    >
                      <span className={styles.styleToggleUnderline}>U</span>
                    </button>
                  </div>
                </div>
                <div className={styles.shadowSwatchGroup}>
                  <label className={styles.label}>Shadow</label>
                  <div className={styles.shadowSwatches}>
                    <button
                      type="button"
                      className={`${styles.shadowSwatch} ${styles.shadowSwatchOff} ${selectedTextLayer.shadow === 'off' ? styles.shadowSwatchActive : ''}`}
                      onClick={() => onUpdateTextLayer(selectedTextLayer.id, { shadow: 'off' })}
                      disabled={backgroundControlsLocked}
                      title="No shadow"
                    >
                      <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><line x1="3" y1="3" x2="13" y2="13" stroke="#999" strokeWidth="1.5" strokeLinecap="round"/><line x1="13" y1="3" x2="3" y2="13" stroke="#999" strokeWidth="1.5" strokeLinecap="round"/></svg>
                    </button>
                    <button
                      type="button"
                      className={`${styles.shadowSwatch} ${styles.shadowSwatchBlack} ${selectedTextLayer.shadow === 'black' ? styles.shadowSwatchActive : ''}`}
                      onClick={() => onUpdateTextLayer(selectedTextLayer.id, { shadow: 'black' })}
                      disabled={backgroundControlsLocked}
                      title="Dark shadow"
                    >
                      <span className={styles.shadowSwatchPreview} style={{ background: '#000' }} />
                    </button>
                    <button
                      type="button"
                      className={`${styles.shadowSwatch} ${styles.shadowSwatchWhite} ${selectedTextLayer.shadow === 'white' ? styles.shadowSwatchActive : ''}`}
                      onClick={() => onUpdateTextLayer(selectedTextLayer.id, { shadow: 'white' })}
                      disabled={backgroundControlsLocked}
                      title="Light shadow"
                    >
                      <span className={styles.shadowSwatchPreview} style={{ background: '#fff' }} />
                    </button>
                  </div>
                </div>
              </div>
              <div className={styles.setupBlock}>
                <SliderRow
                  label="Font size"
                  displayValue={`${Math.round(selectedTextLayer.fontSizePct * 100)}%`}
                  min={3}
                  max={25}
                  value={Math.round(selectedTextLayer.fontSizePct * 100)}
                  disabled={backgroundControlsLocked}
                  onNudgeDown={() => onNudgeTextFontSize(selectedTextLayer.id, -0.005)}
                  onNudgeUp={() => onNudgeTextFontSize(selectedTextLayer.id, 0.005)}
                  onChange={(v) => onUpdateTextLayer(selectedTextLayer.id, { fontSizePct: v / 100 })}
                />
              </div>
              {!selectedTextLayer.printZoneCorner && (
                <div className={styles.setupBlock}>
                  <SliderRow
                    label="Vertical position"
                    displayValue={Math.round(selectedTextLayer.yPct * 100)}
                    min={0}
                    max={100}
                    value={Math.round(selectedTextLayer.yPct * 100)}
                    disabled={backgroundControlsLocked}
                    onNudgeDown={() => onUpdateTextLayer(selectedTextLayer.id, { yPct: Math.max(0, selectedTextLayer.yPct - 0.01) })}
                    onNudgeUp={() => onUpdateTextLayer(selectedTextLayer.id, { yPct: Math.min(1, selectedTextLayer.yPct + 0.01) })}
                    onChange={(v) => onUpdateTextLayer(selectedTextLayer.id, { yPct: v / 100 })}
                  />
                  <p className="mt-2 text-xs text-muted">Tip: drag the text on the shirt preview to move it.</p>
                </div>
              )}
            </>
          )}
          <div className={styles.setupBlock}>
            <button
              type="button"
              className={`${styles.printZoneCheckboxLabel} ${selectedTextLayer.printZoneCorner ? styles.printZoneCheckboxLabelActive : ''}`}
              onClick={() => togglePrintZoneCorner(selectedTextLayer)}
              disabled={backgroundControlsLocked}
            >
              <input
                type="checkbox"
                className={styles.printZoneCheckbox}
                checked={!!selectedTextLayer.printZoneCorner}
                readOnly
                tabIndex={-1}
              />
              <span>Add text in corner?</span>
            </button>
            {selectedTextLayer.printZoneCorner && (
              <div className={styles.printZoneCornerGrid}>
                {CORNER_OPTIONS.map((corner) => (
                  <button
                    key={corner.value}
                    type="button"
                    className={`${styles.printZoneCornerBtn} ${selectedTextLayer.printZoneCorner === corner.value ? styles.printZoneCornerBtnActive : ''}`}
                    onClick={() => setPrintZoneCorner(selectedTextLayer, corner.value)}
                    disabled={backgroundControlsLocked}
                    aria-label={corner.label}
                    title={corner.label}
                  >
                    <CornerIcon corner={corner.value} />
                  </button>
                ))}
              </div>
            )}
          </div>
          {cornerImageSection()}
        </div>
      )}
      {showCornerImageStandalone && (
        <div className={styles.textLayerEditor}>{cornerImageSection()}</div>
      )}
    </div>
  )
}
