'use client'

import { useEffect } from 'react'
import type { TextLayer, FontOption, PrintZoneCorner } from './types'
import styles from './styles'
import SliderRow from './parts/SliderRow'
import CornerIcon from './parts/CornerIcon'
import { CORNER_OPTIONS } from './constants'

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
  takenCorner?: PrintZoneCorner | null
  logoCorner?: PrintZoneCorner | null
  onSnapToLogo?: (layerId: string) => void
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
  takenCorner = null,
  logoCorner = null,
  onSnapToLogo,
  setSelectedTextLayerId,
}: TextLayerEditorProps) {
  useEffect(() => {
    if (!selectedTextLayer) return
    if (selectedTextLayer.text !== 'Add text') return
    onUpdateTextLayer(selectedTextLayer.id, { text: '' })
  }, [selectedTextLayer, onUpdateTextLayer])

  const cornerOptions = CORNER_OPTIONS.filter((corner) => corner.value !== takenCorner)
  const underLogo = !!logoCorner && selectedTextLayer?.printZoneCorner === logoCorner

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
        fontSizePct: layer.printZonePreviousFontSizePct ?? layer.fontSizePct,
        printZonePreviousFontSizePct: undefined,
        printZonePreviousXPct: undefined,
        printZonePreviousYPct: undefined,
      })
      return
    }
    const corner = takenCorner === 'top-right' ? 'top-left' : 'top-right'
    const position = getPrintZoneCornerPosition(corner)
    onUpdateTextLayer(layer.id, {
      printZoneCorner: corner,
      printZonePreviousXPct: layer.xPct,
      printZonePreviousYPct: layer.yPct,
      ...(position ?? {}),
    })
  }

  return (
    <div>
      {textLayers.length === 0 ? (
        <p className={styles.textOverlayEmpty}>No text layers yet.</p>
      ) : textLayers.length > 1 ? (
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
        <div className={`${styles.textLayerEditor} first:mt-0`}>
          <div className={styles.setupBlock}>
            <label className={styles.label}>Text</label>
            <input
              className={styles.input}
              type="text"
              value={selectedTextLayer.text === 'Add text' ? '' : selectedTextLayer.text}
              onChange={(e) => onUpdateTextLayer(selectedTextLayer.id, { text: e.target.value })}
              disabled={backgroundControlsLocked}
              placeholder="Add Your Text Here"
            />
          </div>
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
          {logoCorner && onSnapToLogo && (
            <div className={styles.setupBlock}>
              {underLogo ? (
                <p className={styles.hint}>Sits under your logo. Pick another corner to move it on its own.</p>
              ) : (
                <button
                  type="button"
                  className={styles.btn}
                  onClick={() => onSnapToLogo(selectedTextLayer.id)}
                  disabled={backgroundControlsLocked}
                >
                  Under the logo
                </button>
              )}
            </div>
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
              <span>Place in a corner</span>
            </button>
            {selectedTextLayer.printZoneCorner && (
              <div className={styles.printZoneCornerGrid}>
                {cornerOptions.map((corner) => (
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
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className={styles.btn} onClick={onAddTextLayer} disabled={backgroundControlsLocked}>
          + Add another text
        </button>
        {textLayers.length === 1 && (
          <button
            type="button"
            className={styles.btn}
            onClick={() => onRemoveTextLayer(textLayers[0].id)}
            disabled={backgroundControlsLocked}
          >
            Remove
          </button>
        )}
      </div>
    </div>
  )
}
