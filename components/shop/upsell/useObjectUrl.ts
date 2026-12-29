import { useLayoutEffect, useState, useEffect, useRef } from "react";
import { cachedPreview } from "./previewCache";

export function useObjectUrl(factory: (() => Promise<Blob>) | null, key: string) {
  const [state, setState] = useState<{
    key: string;
    url: string | null;
    blob: Blob | null;
    failed: boolean;
  }>();
  const factoryRef = useRef(factory);
  useLayoutEffect(() => { factoryRef.current = factory })
  useEffect(() => {
    const render = factoryRef.current;
    if (!render) return;
    let cancelled = false;
    let created: string | undefined;
    cachedPreview(key, render)
      .then((blob) => {
        if (cancelled) return;
        created = URL.createObjectURL(blob);
        setState({ key, url: created, blob, failed: false });
      })
      .catch(() => {
        if (!cancelled) setState({ key, url: null, blob: null, failed: true });
      });
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [key]);
  return state?.key === key ? state : { url: null, blob: null, failed: false };
}
