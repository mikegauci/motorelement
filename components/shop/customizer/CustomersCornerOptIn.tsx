'use client'

import Image from 'next/image'
import { ChevronDown } from 'lucide-react'

const STEPS = [
  {
    images: ['/images/gallery/builds/mustang-before-1.jpg'],
    title: 'You tick the box',
    body: 'Order as usual with this box ticked. It changes nothing about your order or price.',
    badge: null,
  },
  {
    images: [
      '/images/gallery/builds/mustang-after-1.jpg',
      '/images/gallery/builds/nsx-after.jpg',
      '/images/gallery/builds/supra-after.jpg',
      '/images/gallery/builds/landcruiser-after.jpg',
    ],
    title: 'We pick standout builds',
    body: 'We look through opted-in orders and choose a few favourite designs.',
    badge: null,
  },
  {
    images: ['/images/gallery/builds/mustang-after-1.jpg'],
    title: 'Your build is featured',
    body: 'Your design goes up on our site and social channels, credited with your first name only.',
    badge: 'Featured · Your first name',
  },
]

export default function CustomersCornerOptIn({
  checked,
  onChange,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <div className="border border-border bg-carbon">
      <label className="flex cursor-pointer items-start gap-3 p-3">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 accent-ignition"
        />
        <span>
          <span className="block font-sub text-xs font-bold uppercase tracking-widest text-white">
            Feature my build in Customer&apos;s Corner
          </span>
          <span className="mt-0.5 block font-body text-xs text-muted">
            If we pick it, we&apos;ll show your design with your first name only.
          </span>
        </span>
      </label>
      <details className="group border-t border-border">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 font-sub text-[11px] font-bold uppercase tracking-widest text-muted transition hover:text-white [&::-webkit-details-marker]:hidden">
          How Customer&apos;s Corner works
          <ChevronDown size={14} className="transition-transform group-open:rotate-180" />
        </summary>
        <div className="px-3 pb-3">
          <ol className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {STEPS.map((step, i) => (
              <li key={step.title} className="flex flex-row gap-3 sm:flex-col">
                <span className="relative grid aspect-square w-24 shrink-0 grid-cols-2 grid-rows-2 overflow-hidden border border-border bg-obsidian sm:w-full">
                  {step.images.map((src) => (
                    <span
                      key={src}
                      className={`relative block ${step.images.length === 1 ? 'col-span-2 row-span-2' : ''}`}
                    >
                      <Image src={src} alt="" fill sizes="(max-width: 640px) 96px, 160px" className="object-cover" />
                    </span>
                  ))}
                  <span className="absolute left-1.5 top-1.5 flex h-5 w-5 items-center justify-center bg-ignition font-sub text-[10px] font-bold text-white">
                    {i + 1}
                  </span>
                  {step.badge && (
                    <span className="absolute inset-x-0 bottom-0 bg-void/85 px-1.5 py-1 text-center font-sub text-[9px] font-bold uppercase tracking-widest text-white">
                      {step.badge}
                    </span>
                  )}
                </span>
                <span className="flex flex-col gap-1">
                  <span className="font-sub text-xs font-bold uppercase tracking-widest text-white">{step.title}</span>
                  <span className="font-body text-xs leading-relaxed text-muted">{step.body}</span>
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-3 font-body text-xs text-muted">
            It&apos;s optional, and we never show your surname, email or address. Changed your mind? Let us know and we&apos;ll take it down.
          </p>
        </div>
      </details>
    </div>
  )
}
