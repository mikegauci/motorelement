export interface LiveCompositeLayers {
  composite: HTMLCanvasElement | null
  artworkOnly: HTMLCanvasElement | null
  textOnly: HTMLCanvasElement | null
  corners: HTMLCanvasElement | null
  frontCorner: HTMLCanvasElement | null
}

type LiveCompositeEvent = 'frame' | 'active'

export interface LiveCompositeHub {
  readonly active: boolean
  readonly layers: LiveCompositeLayers | null
  setActive: (active: boolean) => void
  publish: (layers: LiveCompositeLayers) => void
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
      layers = next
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
