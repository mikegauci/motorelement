'use client'

import { useCallback, useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { useCustomizer } from './CustomizerContext'
import { markGestureGuideSeen } from '@/hooks/useMockupGestures'

const KEYFRAMES = `
@keyframes me-guide-tap { 0%, 15% { transform: scale(1); opacity: 0 } 25% { opacity: 1 } 40% { transform: scale(0.8); opacity: 1 } 60%, 100% { transform: scale(1.4); opacity: 0 } }
@keyframes me-guide-select { 0%, 35% { opacity: 0 } 45%, 90% { opacity: 1 } 100% { opacity: 0 } }
@keyframes me-guide-drag { 0%, 10% { transform: translateY(10px) } 50%, 60% { transform: translateY(-10px) } 100% { transform: translateY(10px) } }
@keyframes me-guide-pinch-box { 0%, 10% { transform: scale(0.75) } 50%, 60% { transform: scale(1.1) } 100% { transform: scale(0.75) } }
@keyframes me-guide-pinch-a { 0%, 10% { transform: translate(6px, 6px) } 50%, 60% { transform: translate(-6px, -6px) } 100% { transform: translate(6px, 6px) } }
@keyframes me-guide-pinch-b { 0%, 10% { transform: translate(-6px, -6px) } 50%, 60% { transform: translate(6px, 6px) } 100% { transform: translate(-6px, -6px) } }
@keyframes me-guide-tilt { 0%, 10% { transform: rotate(-22deg) } 50%, 60% { transform: rotate(0deg) } 100% { transform: rotate(-22deg) } }
.me-guide-tilt { animation: me-guide-tilt 2.4s ease-in-out infinite }
.me-guide-tap { animation: me-guide-tap 2.4s ease-in-out infinite }
.me-guide-select { animation: me-guide-select 2.4s ease-in-out infinite }
.me-guide-drag { animation: me-guide-drag 2.4s ease-in-out infinite }
.me-guide-pinch-box { animation: me-guide-pinch-box 2.4s ease-in-out infinite }
.me-guide-pinch-a { animation: me-guide-pinch-a 2.4s ease-in-out infinite }
.me-guide-pinch-b { animation: me-guide-pinch-b 2.4s ease-in-out infinite }
@media (prefers-reduced-motion: reduce) {
  .me-guide-tap, .me-guide-select, .me-guide-drag, .me-guide-pinch-box, .me-guide-pinch-a, .me-guide-pinch-b, .me-guide-tilt { animation: none }
  .me-guide-select { opacity: 1 }
}
`

function Finger({ className = '' }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`absolute h-4 w-4 rounded-full border-2 border-white bg-white/40 ${className}`}
    />
  )
}

function DemoTile({ children }: { children: React.ReactNode }) {
  return (
    <div aria-hidden className="relative h-[72px] w-[72px] shrink-0 overflow-hidden border border-border bg-carbon">
      {children}
    </div>
  )
}

const STEPS = [
  {
    title: 'Tap to select',
    body: 'Tap the car, background or text. The chips above the preview do the same.',
    demo: (
      <DemoTile>
        <span className="absolute left-3 right-3 top-5 bottom-5 bg-white/15" />
        <span
          className="me-guide-select absolute left-2.5 right-2.5 top-[18px] bottom-[18px] border-2 border-ignition"
        />
        <Finger className="me-guide-tap left-[28px] top-[28px]" />
      </DemoTile>
    ),
  },
  {
    title: 'Drag to move',
    body: 'With an item selected, slide one finger up or down. Anything in a corner moves to the corner you drag it towards. With nothing selected, the page scrolls.',
    demo: (
      <DemoTile>
        <span className="me-guide-drag absolute inset-0 flex items-center justify-center">
          <span className="relative h-6 w-11 border-2 border-ignition bg-white/15">
            <Finger className="left-[10px] top-[2px]" />
          </span>
        </span>
      </DemoTile>
    ),
  },
  {
    title: 'Pinch to resize',
    body: 'Use two fingers to make the selected item bigger or smaller.',
    demo: (
      <DemoTile>
        <span className="me-guide-pinch-box absolute inset-0 flex items-center justify-center">
          <span className="h-8 w-12 border-2 border-ignition bg-white/15" />
        </span>
        <Finger className="me-guide-pinch-a left-[14px] top-[14px]" />
        <Finger className="me-guide-pinch-b right-[14px] bottom-[14px]" />
      </DemoTile>
    ),
  },
  {
    title: 'Drag the red dot to tilt',
    body: 'With the car selected, drag the red dot on its corner to turn the car until it sits level. Reset undoes your changes.',
    demo: (
      <DemoTile>
        <span className="me-guide-tilt absolute inset-0 flex items-center justify-center">
          <span className="relative h-6 w-10 border-2 border-ignition bg-white/15">
            <span className="absolute -right-[7px] -top-[7px] h-3 w-3 rounded-full border-2 border-white bg-ignition" />
          </span>
        </span>
      </DemoTile>
    ),
  },
]

export default function GestureGuide() {
  const { gestureGuideOpen, setGestureGuideOpen } = useCustomizer()
  const dialogRef = useRef<HTMLDivElement>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)

  const close = useCallback(() => {
    markGestureGuideSeen()
    setGestureGuideOpen(false)
  }, [setGestureGuideOpen])

  useEffect(() => {
    if (!gestureGuideOpen) return
    const previouslyFocused = document.activeElement as HTMLElement | null
    const hadOverlay = !!document.body.dataset.meOverlay
    if (!hadOverlay) document.body.dataset.meOverlay = 'gesture-guide'
    confirmRef.current?.focus({ preventScroll: true })
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
        close()
        return
      }
      if (e.key !== 'Tab') return
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>('button')
      if (!focusable || focusable.length === 0) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      if (!hadOverlay && document.body.dataset.meOverlay === 'gesture-guide') delete document.body.dataset.meOverlay
      previouslyFocused?.focus?.({ preventScroll: true })
    }
  }, [gestureGuideOpen, close])

  if (!gestureGuideOpen) return null

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-void/70 backdrop-blur-sm sm:items-center sm:p-4">
      <style>{KEYFRAMES}</style>
      <button type="button" aria-label="Close guide" tabIndex={-1} className="absolute inset-0 cursor-default" onClick={close} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="gesture-guide-title"
        aria-describedby="gesture-guide-intro"
        className="relative max-h-[100dvh] w-full max-w-md overflow-y-auto border border-border bg-obsidian p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
      >
        <button
          type="button"
          onClick={close}
          aria-label="Close guide"
          className="absolute right-3 top-3 p-2 text-muted transition-colors hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>
        <p className="font-sub text-xs font-bold uppercase tracking-widest text-ignition">Touch controls</p>
        <h2 id="gesture-guide-title" className="mt-2 font-heading text-3xl font-black uppercase leading-none text-white">
          Move it with your fingers
        </h2>
        <p id="gesture-guide-intro" className="mt-2 text-sm leading-relaxed text-muted">
          Edit the design right on the preview. The sliders below still work for fine tweaks.
        </p>
        <ul className="mt-5 flex flex-col gap-4">
          {STEPS.map((step) => (
            <li key={step.title} className="flex items-center gap-4">
              {step.demo}
              <div>
                <p className="font-sub text-xs font-bold uppercase tracking-widest text-white">{step.title}</p>
                <p className="mt-1 text-sm leading-snug text-muted">{step.body}</p>
              </div>
            </li>
          ))}
        </ul>
        <button
          ref={confirmRef}
          type="button"
          onClick={close}
          className="mt-6 w-full bg-ignition px-4 py-3 font-sub text-sm font-bold uppercase tracking-widest text-white transition-colors hover:bg-ignition/90"
        >
          Got it
        </button>
      </div>
    </div>
  )
}
