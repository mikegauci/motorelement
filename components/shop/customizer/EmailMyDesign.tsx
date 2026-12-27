'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Mail } from 'lucide-react'
import { directUpload } from '@/lib/uploads/directUpload'
import { FIRST_ORDER_PERCENT_OFF } from '@/lib/conversion/offer'
import { SESSION_KEY } from './constants'

type Status = 'idle' | 'sending' | 'sent' | 'error'

const DROPPED_KEYS = ['carImagePreview', 'customBackgroundImagePreview', 'customBackgroundImageDataUrl', 'tweakNotes']

function readSnapshot(): Record<string, unknown> | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const snapshot = JSON.parse(raw) as Record<string, unknown>
    for (const key of DROPPED_KEYS) delete snapshot[key]
    return snapshot
  } catch {
    return null
  }
}

function collectDataUrls(value: unknown, found: Set<string>) {
  if (typeof value === 'string') {
    if (value.startsWith('data:image/')) found.add(value)
    return
  }
  if (Array.isArray(value)) {
    value.forEach((item) => collectDataUrls(item, found))
    return
  }
  if (value && typeof value === 'object') {
    Object.values(value).forEach((item) => collectDataUrls(item, found))
  }
}

function replaceStrings(value: unknown, map: Map<string, string | null>): unknown {
  if (typeof value === 'string') return map.has(value) ? map.get(value) : value
  if (Array.isArray(value)) return value.map((item) => replaceStrings(item, map))
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, replaceStrings(item, map)])
    )
  }
  return value
}

async function uploadBlob(kind: 'design-asset' | 'thumbnail', blob: Blob) {
  const contentType = kind === 'thumbnail' ? 'image/jpeg' : blob.type || 'image/png'
  const body = kind === 'thumbnail' ? { kind, designId: crypto.randomUUID() } : { kind }
  const target = await directUpload('/api/uploads', body, blob, contentType)
  return target.publicUrl
}

async function persistDataUrls(snapshot: Record<string, unknown>) {
  const found = new Set<string>()
  collectDataUrls(snapshot, found)
  const map = new Map<string, string | null>()
  await Promise.all(
    Array.from(found).map(async (dataUrl) => {
      try {
        const blob = await (await fetch(dataUrl)).blob()
        map.set(dataUrl, await uploadBlob('design-asset', blob))
      } catch {
        map.set(dataUrl, null)
      }
    })
  )
  return replaceStrings(snapshot, map) as Record<string, unknown>
}

export default function EmailMyDesign({
  productSlug,
  colorTitle,
  sizeTitle,
  buildMockup,
}: {
  productSlug: string
  colorTitle: string | null
  sizeTitle: string | null
  buildMockup: () => Promise<Blob> | null
}) {
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [website, setWebsite] = useState('')
  const [status, setStatus] = useState<Status>('idle')
  const [error, setError] = useState<string | null>(null)

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (status === 'sending') return
    setStatus('sending')
    setError(null)
    try {
      const snapshot = readSnapshot()
      if (!snapshot) throw new Error('Generate your illustration first.')
      const mockupPromise = buildMockup()
      const [persisted, mockupUrl] = await Promise.all([
        persistDataUrls(snapshot),
        mockupPromise
          ? mockupPromise.then((blob) => uploadBlob('thumbnail', blob)).catch(() => null)
          : Promise.resolve(null),
      ])
      const res = await fetch('/api/designs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          website,
          productSlug,
          colorTitle,
          sizeTitle,
          snapshot: persisted,
          mockupUrl,
        }),
      })
      const data = (await res.json().catch(() => ({}))) as { error?: string }
      if (!res.ok) throw new Error(data.error || "We couldn't email your design. Please try again.")
      setStatus('sent')
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't email your design. Please try again.")
      setStatus('error')
    }
  }

  if (status === 'sent') {
    return (
      <div role="status" className="mt-3 border border-border bg-obsidian p-4">
        <p className="flex items-center gap-2 font-sub text-xs font-bold uppercase tracking-widest text-white">
          <Mail size={14} className="text-ignition" />
          Design sent
        </p>
        <p className="mt-2 text-sm text-muted">
          Check your inbox for your design and a link to finish it later. The link works for 30 days.
        </p>
      </div>
    )
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-3 flex w-full items-center justify-center gap-2 border border-border bg-carbon px-4 py-3 font-sub text-xs font-bold uppercase tracking-widest text-white transition hover:border-white/30 hover:bg-white/10"
      >
        <Mail size={14} />
        Email me my design
      </button>
    )
  }

  return (
    <form onSubmit={submit} className="mt-3 border border-border bg-obsidian p-4" noValidate>
      <label
        htmlFor="email-my-design"
        className="block font-sub text-xs font-bold uppercase tracking-widest text-white"
      >
        Email me my design
      </label>
      <p className="mt-2 text-sm text-muted">
        We&apos;ll send your design and a link to finish it later. Unsubscribe anytime.
      </p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          id="email-my-design"
          type="email"
          inputMode="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
          aria-invalid={status === 'error' || undefined}
          aria-describedby={error ? 'email-my-design-error' : undefined}
          className="min-w-0 flex-1 border border-border bg-carbon px-4 py-3 text-base text-white placeholder:text-muted focus:border-ignition focus:outline-none"
        />
        <input
          type="text"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(event) => setWebsite(event.target.value)}
          className="hidden"
          aria-hidden="true"
        />
        <button
          type="submit"
          disabled={status === 'sending' || !email.trim()}
          className="bg-ignition px-5 py-3 font-sub text-xs font-bold uppercase tracking-widest text-white transition hover:bg-ignition/90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {status === 'sending' ? 'Sending…' : 'Send'}
        </button>
      </div>
      {error && (
        <p id="email-my-design-error" role="alert" className="mt-2 text-sm text-ignition">
          {error}
        </p>
      )}
      <p className="mt-3 text-[11px] leading-relaxed text-muted">
        If you haven&apos;t ordered by tomorrow, we&apos;ll send one reminder with {FIRST_ORDER_PERCENT_OFF}% off
        your first order. See our{' '}
        <Link href="/privacy" className="underline underline-offset-2 hover:text-white">
          privacy policy
        </Link>
        .
      </p>
    </form>
  )
}
