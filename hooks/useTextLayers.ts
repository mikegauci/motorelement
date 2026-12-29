'use client'

import { useLayoutEffect, useState, useMemo, useRef, useEffect } from 'react'
import type { TextLayer, FontOption } from '@/components/shop/customizer/types'
import {
  createTextLayer,
  clampTextPct,
  clampTextFontSizePct,
  getLayerId,
} from '@/components/shop/customizer/helpers'
import type { TextDefaults } from '@/lib/shop/recommendations'

function matchesDefaults(layer: TextLayer, defaults: TextDefaults) {
  return layer.color === defaults.color && layer.shadow === defaults.shadow
}

export function useTextLayers(availableFontOptions: FontOption[], defaults: TextDefaults) {
  const [textLayers, setTextLayers] = useState<TextLayer[]>([])
  const [selectedTextLayerId, setSelectedTextLayerId] = useState<string | null>(null)
  const textLayersRef = useRef<TextLayer[]>([])
  useLayoutEffect(() => { textLayersRef.current = textLayers })
  const defaultsRef = useRef(defaults)

  useEffect(() => {
    const previous = defaultsRef.current
    defaultsRef.current = defaults
    if (
      previous.color === defaults.color &&
      previous.shadow === defaults.shadow &&
      previous.yPct === defaults.yPct
    ) return
    setTextLayers((prev) =>
      prev.map((layer, index) => {
        let next = layer
        if (matchesDefaults(layer, previous)) {
          next = { ...next, color: defaults.color, shadow: defaults.shadow }
        }
        if (index === 0 && layer.yPct === previous.yPct && layer.printZoneCorner === null) {
          next = { ...next, yPct: defaults.yPct }
        }
        return next
      })
    )
  }, [defaults])

  const selectedTextLayer = useMemo(
    () => textLayers.find((l) => l.id === selectedTextLayerId) ?? null,
    [textLayers, selectedTextLayerId]
  )

  function addTextLayer({ side = null, start }: { side?: TextLayer['side']; start?: Partial<TextLayer> } = {}) {
    const id = getLayerId()
    const siblings = textLayersRef.current.filter((l) => side === null || l.side === side)
    const sourceLayer = siblings.find((l) => l.id === selectedTextLayerId) ?? siblings[siblings.length - 1]
    const layer = createTextLayer(id, availableFontOptions[0]?.value || 'Arial')
    layer.color = defaultsRef.current.color
    layer.shadow = defaultsRef.current.shadow
    layer.yPct = defaultsRef.current.yPct
    layer.side = side
    if (!sourceLayer) Object.assign(layer, start)
    if (sourceLayer) {
      if (side) layer.printZoneCorner = sourceLayer.printZoneCorner
      layer.fontSizePct = sourceLayer.fontSizePct
      layer.yPct = clampTextPct(sourceLayer.yPct + 0.1)
    }
    setTextLayers((prev) => [...prev, layer])
    setSelectedTextLayerId(id)
  }

  function updateTextLayer(layerId: string, patch: Partial<TextLayer>) {
    setTextLayers((prev) =>
      prev.map((layer) => {
        if (layer.id !== layerId) return layer
        const next = { ...layer, ...patch }
        if (typeof next.xPct === 'number') next.xPct = clampTextPct(next.xPct)
        if (typeof next.yPct === 'number') next.yPct = clampTextPct(next.yPct)
        if (typeof next.fontSizePct === 'number') next.fontSizePct = clampTextFontSizePct(next.fontSizePct)
        return next
      })
    )
  }

  function nudgeTextFontSize(layerId: string, delta: number) {
    const layer = textLayersRef.current.find((it) => it.id === layerId)
    if (!layer) return
    updateTextLayer(layerId, { fontSizePct: layer.fontSizePct + delta })
  }

  function removeTextLayer(layerId: string) {
    const prev = textLayersRef.current
    const next = prev.filter((l) => l.id !== layerId)
    setTextLayers(next)
    setSelectedTextLayerId((id) => (id !== layerId ? id : (next[0]?.id ?? null)))
  }

  function moveTextLayer(layerId: string, direction: number) {
    setTextLayers((prev) => {
      const index = prev.findIndex((l) => l.id === layerId)
      if (index < 0) return prev
      let target = index + direction
      while (prev[target] && prev[target].side !== prev[index].side) target += direction
      if (!prev[target]) return prev
      const next = [...prev]
      const [moved] = next.splice(index, 1)
      next.splice(target, 0, moved)
      return next
    })
  }

  function resetTextLayers() {
    setTextLayers([])
    setSelectedTextLayerId(null)
  }

  return {
    textLayers,
    setTextLayers,
    textLayersRef,
    selectedTextLayerId,
    setSelectedTextLayerId,
    selectedTextLayer,
    addTextLayer,
    updateTextLayer,
    nudgeTextFontSize,
    removeTextLayer,
    moveTextLayer,
    resetTextLayers,
  }
}
