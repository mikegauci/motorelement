export interface LiveCompositeLayers {
  composite: HTMLCanvasElement | null
  textOnly: HTMLCanvasElement | null
  corners: HTMLCanvasElement | null
  otherCorners: HTMLCanvasElement | null
  chest: HTMLCanvasElement | null
}

const NO_LAYERS: LiveCompositeLayers = {
  composite: null,
  textOnly: null,
  corners: null,
  otherCorners: null,
  chest: null,
}

type LiveCompositeEvent = 'frame' | 'active'

export interface LiveCompositeHub {
  readonly active: boolean
  readonly layers: LiveCompositeLayers | null
  setActive: (active: boolean) => void
  publish: (layers: Partial<LiveCompositeLayers>) => void
  subscribe: (listener: (event: LiveCompositeEvent) => void) => () => void
}

export function createLiveCompositeHub(): LiveCompositeHub {
  let active = false
  let layers: LiveCompositeLayers | null = null
  const listeners = new Set<(event: LiveCompositeEvent) => void>()
  const emit = (event: LiveCompositeEvent) => {
    listeners.forEach((listener) => listener(event))
  }
  return {
    get active() {
      return active
    },
    get layers() {
      return layers
    },
    setActive(next) {
      if (active === next) return
      active = next
      emit('active')
    },
    publish(next) {
      layers = { ...(layers ?? NO_LAYERS), ...next }
      emit('frame')
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
