'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Revision } from '@/components/shop/customizer/types'
import { directUpload } from '@/lib/uploads/directUpload'

export function useOffloadedImages(enabled: boolean, revisions: Revision[]) {
  const [urls, setUrls] = useState<ReadonlyMap<string, string>>(() => new Map())
  const requested = useRef(new Set<string>())

  useEffect(() => {
    if (!enabled) return
    for (const { url } of revisions) {
      if (!url.startsWith('data:') || requested.current.has(url)) continue
      requested.current.add(url)
      void (async () => {
        try {
          const blob = await (await fetch(url)).blob()
          const { publicUrl } = await directUpload(
            '/api/uploads',
            { kind: 'design-asset' },
            blob,
            blob.type || 'image/png',
          )
          if (publicUrl) setUrls((prev) => new Map(prev).set(url, publicUrl))
        } catch (err) {
          console.warn('Could not store the illustration for later editing', err)
        }
      })()
    }
  }, [enabled, revisions])

  return useCallback(
    (list: Revision[]) => list.map((rev) => ({ ...rev, url: urls.get(rev.url) ?? rev.url })),
    [urls],
  )
}
