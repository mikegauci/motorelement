'use client'
/* eslint-disable @next/next/no-img-element */

import { useLayoutEffect, useEffect, useRef } from 'react'

interface ImageLightboxProps {
  src: string | null
  alt: string
  onClose: () => void
  panelColor?: string | null
}

export default function ImageLightbox({ src, alt, onClose, panelColor }: ImageLightboxProps) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const onCloseRef = useRef(onClose)
  useLayoutEffect(() => { onCloseRef.current = onClose })

  useEffect(() => {
    if (!src) return
    const previouslyFocused = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        onCloseRef.current()
      } else if (e.key === 'Tab') {
        e.preventDefault()
        closeRef.current?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      previouslyFocused?.focus?.()
    }
  }, [src])

  if (!src) return null
  const framed = panelColor !== undefined
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 cursor-pointer p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={alt}
    >
      <button
        ref={closeRef}
        type="button"
        aria-label="Close preview"
        className="absolute top-4 right-4 w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center text-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black"
        onClick={onClose}
      >✕</button>
      {framed ? (
        <div
          className={`cursor-default border border-border p-6 sm:p-10 ${panelColor ? '' : 'bg-obsidian'}`}
          style={panelColor ? { backgroundColor: panelColor } : undefined}
          onClick={(e) => e.stopPropagation()}
        >
          <img
            src={src}
            alt={alt}
            className="block w-[min(72vw,420px)] max-h-[70vh] object-contain"
          />
        </div>
      ) : (
        <img
          src={src}
          alt={alt}
          className="max-w-[90vw] max-h-[90vh] object-contain rounded"
          onClick={(e) => e.stopPropagation()}
        />
      )}
    </div>
  )
}
