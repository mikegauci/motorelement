import type { CartItem } from '@/hooks/useCart'
import {
  PENDING_BACKGROUND_KEY,
  PENDING_GENERATION_KEY,
  PENDING_SECOND_GENERATION_KEY,
  SESSION_KEY,
} from './constants'
import { fetchUrlAsDataUrl } from './helpers'
import type { SecondCarSnapshot } from '@/hooks/useSecondCar'

const DESIGNS_KEY = 'motorelement-cart-designs'
const HANDOFF_KEY = 'motorelement-design-handoff'
const MAX_DESIGNS = 12
const PREVIEW_KEYS = ['carImagePreview', 'customBackgroundImagePreview', 'tweakNotes']
const HEAVY_KEYS = ['carImageDataUrl', 'customBackgroundImageDataUrl']

export const BUNDLE_PARAM = 'bundle'
export const EDIT_PARAM = 'edit'

type StoredDesign = { ref: string; snapshot: Record<string, unknown> }

export type DesignHandoff = {
  id: string
  mode: 'bundle' | 'edit'
  ref: string | null
  slug: string
  color: string
  size: string
  photoSignature: string | null
}

function readJson<T>(storage: Storage, key: string): T | null {
  try {
    const raw = storage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function readDesigns(): StoredDesign[] {
  const designs = readJson<StoredDesign[]>(localStorage, DESIGNS_KEY)
  return Array.isArray(designs) ? designs : []
}

function writeDesigns(designs: StoredDesign[]) {
  let kept = designs.slice(-MAX_DESIGNS)
  while (kept.length > 0) {
    try {
      localStorage.setItem(DESIGNS_KEY, JSON.stringify(kept))
      return true
    } catch {
      kept = kept.slice(1)
    }
  }
  try {
    localStorage.removeItem(DESIGNS_KEY)
  } catch {
    return false
  }
  return false
}

function secondCarOf(snapshot: Record<string, unknown>) {
  const second = snapshot.secondCar
  return second && typeof second === 'object' ? (second as Partial<SecondCarSnapshot>) : null
}

function withoutPhotos(snapshot: Record<string, unknown>) {
  const second = secondCarOf(snapshot)
  return {
    ...without(snapshot, HEAVY_KEYS),
    ...(second ? { secondCar: { ...second, photo: null } } : {}),
  }
}

function largeCarOnly(snapshot: Record<string, unknown>) {
  const second = secondCarOf(snapshot)
  const single = without(snapshot, ['secondCar'])
  if (!second?.enabled || !second.firstOnChest || second.sameAsFirst) return single
  const designer = snapshot.illustrationMode === 'designer'
  if (designer ? !second.photo : !second.revisions?.length) return single
  return {
    ...single,
    carImageDataUrl: second.photo ?? null,
    customerNotes: second.notes ?? '',
    composedPromptNotes: second.composedNotes ?? '',
    carRotation: second.carRotation ?? null,
    revisions: second.revisions ?? [],
    viewIndex: second.viewIndex ?? Math.max(0, (second.revisions?.length ?? 0) - 1),
  }
}

function without(snapshot: Record<string, unknown>, keys: string[]) {
  const copy = { ...snapshot }
  for (const key of keys) delete copy[key]
  return copy
}

export function photoSignature(photo: unknown): string | null {
  if (typeof photo !== 'string' || !photo) return null
  return `${photo.length}:${photo.slice(-96)}`
}

export function editableRef(item: CartItem): string | null {
  if (item.lineKind === 'brand') return null
  return item.illustrationMode === 'designer'
    ? (item.customerPhotoUrl ?? null)
    : (item.artworkUrl ?? null)
}

export function rememberDesign(ref: string) {
  const current = readJson<Record<string, unknown>>(sessionStorage, SESSION_KEY)
  if (!current) return
  const snapshot = without(current, PREVIEW_KEYS)
  const others = readDesigns().filter((design) => design.ref !== ref)
  try {
    localStorage.setItem(DESIGNS_KEY, JSON.stringify([...others, { ref, snapshot }].slice(-MAX_DESIGNS)))
  } catch {
    if (!writeDesigns([...others, { ref, snapshot }])) {
      writeDesigns([...others, { ref, snapshot: withoutPhotos(snapshot) }])
    }
  }
}

export function forgetDesignsExcept(refs: Set<string>) {
  const designs = readDesigns()
  const kept = designs.filter((design) => refs.has(design.ref))
  if (kept.length !== designs.length) writeDesigns(kept)
}

export function hasDesign(ref: string | null) {
  return !!ref && readDesigns().some((design) => design.ref === ref)
}

function findSnapshot(refs: (string | null | undefined)[]) {
  const designs = readDesigns()
  for (const ref of refs) {
    const design = ref ? designs.find((entry) => entry.ref === ref) : undefined
    if (design) return { ...design.snapshot }
  }
  return null
}

function openSnapshot(snapshot: Record<string, unknown>, handoff: DesignHandoff) {
  if (typeof snapshot.carImageDataUrl === 'string') snapshot.carImagePreview = snapshot.carImageDataUrl
  if (typeof snapshot.customBackgroundImageDataUrl === 'string') {
    snapshot.customBackgroundImagePreview = snapshot.customBackgroundImageDataUrl
  }
  try {
    sessionStorage.removeItem(PENDING_GENERATION_KEY)
    sessionStorage.removeItem(PENDING_SECOND_GENERATION_KEY)
    sessionStorage.removeItem(PENDING_BACKGROUND_KEY)
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(snapshot))
    sessionStorage.setItem(HANDOFF_KEY, JSON.stringify(handoff))
  } catch {
    return false
  }
  return true
}

export function startBundleCustomize(handoff: Pick<DesignHandoff, 'ref' | 'slug' | 'color' | 'size'>): string | null {
  const stored = findSnapshot([handoff.ref])
  if (!stored) return null
  const snapshot: Record<string, unknown> = largeCarOnly(stored)
  const id = Math.random().toString(36).slice(2, 10)
  const opened = openSnapshot(snapshot, {
    ...handoff,
    id,
    mode: 'bundle',
    photoSignature: photoSignature(snapshot.carImageDataUrl),
  })
  return opened ? id : null
}

export function editHref(slug: string, lineId: string) {
  return `/product/${slug}?${EDIT_PARAM}=${encodeURIComponent(lineId)}`
}

export async function startCartEdit(item: CartItem, slug: string): Promise<boolean> {
  if (!item.lineId || item.lineKind === 'brand') return false
  const stored = findSnapshot([editableRef(item), item.bundleSourceRef])
  if (!stored) return false
  const snapshot: Record<string, unknown> = item.lineKind === 'bundle' ? largeCarOnly(stored) : stored
  if (item.illustrationMode === 'designer' && typeof snapshot.carImageDataUrl !== 'string' && item.customerPhotoUrl) {
    try {
      snapshot.carImageDataUrl = await fetchUrlAsDataUrl(item.customerPhotoUrl)
    } catch {
      return false
    }
  }
  const second = secondCarOf(snapshot)
  const secondPhotoUrl = item.designerLayout?.secondCar?.photoUrl
  if (second?.enabled && !second.photo && secondPhotoUrl) {
    try {
      snapshot.secondCar = { ...second, photo: await fetchUrlAsDataUrl(secondPhotoUrl) }
    } catch {
      return false
    }
  }
  snapshot.artworkSide = item.artworkSide ?? snapshot.artworkSide
  return openSnapshot(snapshot, {
    id: item.lineId,
    mode: 'edit',
    ref: item.lineKind === 'bundle' ? (item.bundleSourceRef ?? null) : null,
    slug,
    color: item.color,
    size: item.size,
    photoSignature: photoSignature(snapshot.carImageDataUrl),
  })
}

export function readDesignHandoff(slug: string): DesignHandoff | null {
  const params = new URLSearchParams(window.location.search)
  const handoff = readJson<DesignHandoff>(sessionStorage, HANDOFF_KEY)
  if (!handoff || handoff.slug !== slug) return null
  const id = params.get(handoff.mode === 'edit' ? EDIT_PARAM : BUNDLE_PARAM)
  return id && handoff.id === id ? handoff : null
}

export function endDesignHandoff() {
  try {
    sessionStorage.removeItem(HANDOFF_KEY)
  } catch {
    return
  }
}
