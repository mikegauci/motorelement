'use client'

import type { DesignerText } from '@/lib/shop/designerLayout'
import { createContext, useContext, useState, useCallback, type ReactNode } from 'react'
import type { MockupPlacement } from './types'
import type { MockupGestureController } from './gestures'
import type { ChestLayer } from './chestLayer'
import { createLiveCompositeHub, type LiveCompositeHub } from './liveComposite'

export type ArtworkSide = 'front' | 'back'
export type IllustrationMode = 'ai' | 'designer' | null

export interface DesignerSpecSide {
  texts: DesignerText[]
  logo: { src: string; label: string; corner: string } | null
}

export type DesignerSpec = Record<ArtworkSide, DesignerSpecSide> & {
  secondCar: {
    photo: string | null
    notes: string
    aiArtworkUrl: string | null
    sameCar: boolean
    smallCar: 'first' | 'second'
  } | null
}
export type SecondCarStatus = 'off' | 'needed' | 'running' | 'preparing' | 'ready'

interface CustomizerContextValue {
  artworkUrl: string | null
  setArtworkUrl: (url: string | null) => void
  compositeDataUrl: string | null
  setCompositeDataUrl: (url: string | null) => void
  textOnlyDataUrl: string | null
  setTextOnlyDataUrl: (url: string | null) => void
  cornersOnlyDataUrl: string | null
  setCornersOnlyDataUrl: (url: string | null) => void
  otherCornersDataUrl: string | null
  setOtherCornersDataUrl: (url: string | null) => void
  logosReady: boolean
  setLogosReady: (ready: boolean) => void
  mockupPlacement: MockupPlacement
  setMockupPlacement: (p: MockupPlacement) => void
  generationStatus: 'idle' | 'running' | 'done' | 'error'
  setGenerationStatus: (s: 'idle' | 'running' | 'done' | 'error') => void
  tshirtBaseImage: string | null
  setTshirtBaseImage: (url: string | null) => void
  productType: string
  setProductType: (t: string) => void
  selectedColorHex: string | null
  setSelectedColorHex: (hex: string | null) => void
  selectedColorTitle: string | null
  setSelectedColorTitle: (title: string | null) => void
  selectedSizeTitle: string | null
  setSelectedSizeTitle: (title: string | null) => void
  mockupThumbnailUrl: string | null
  setMockupThumbnailUrl: (url: string | null) => void
  artworkSide: ArtworkSide
  setArtworkSide: (s: ArtworkSide) => void
  mockupViewSide: ArtworkSide
  setMockupViewSide: (s: ArtworkSide) => void
  mockupBaseNaturalWidth: number | null
  mockupBaseNaturalHeight: number | null
  setMockupBaseNaturalSize: (size: { width: number; height: number } | null) => void
  downloadArtworkEnabled: boolean
  setDownloadArtworkEnabled: (enabled: boolean) => void
  artworkHasExtras: boolean
  setArtworkHasExtras: (hasExtras: boolean) => void
  oppositeSideHasContent: boolean
  setOppositeSideHasContent: (hasContent: boolean) => void
  illustrationMode: IllustrationMode
  setIllustrationMode: (mode: IllustrationMode) => void
  customerPhotoDataUrl: string | null
  setCustomerPhotoDataUrl: (url: string | null) => void
  largeCarPhotoDataUrl: string | null
  setLargeCarPhotoDataUrl: (url: string | null) => void
  customerNotes: string
  setCustomerNotes: (notes: string) => void
  designerBackgroundUrl: string | null
  setDesignerBackgroundUrl: (url: string | null) => void
  designerSpec: DesignerSpec | null
  setDesignerSpec: (spec: DesignerSpec | null) => void
  aiArtworkUrl: string | null
  setAiArtworkUrl: (url: string | null) => void
  designerIncludeSourceFiles: boolean
  setDesignerIncludeSourceFiles: (enabled: boolean) => void
  designerPriority: boolean
  setDesignerPriority: (enabled: boolean) => void
  customersCornerOptIn: boolean
  setCustomersCornerOptIn: (enabled: boolean) => void
  carGenerationId: string | null
  setCarGenerationId: (id: string | null) => void
  carRotation: number
  setCarRotation: (degrees: number) => void
  carGenerating: boolean
  setCarGenerating: (running: boolean) => void
  mockupTextDragStart: MockupTextDragStart | null
  setMockupTextDragStart: (start: MockupTextDragStart | null) => void
  mockupGestures: MockupGestureController | null
  setMockupGestures: (controller: MockupGestureController | null) => void
  gestureTargetId: string | null
  setGestureTargetId: (id: string | null) => void
  gestureGuideOpen: boolean
  setGestureGuideOpen: (open: boolean) => void
  liveComposite: LiveCompositeHub
  twoCar: boolean
  setTwoCar: (enabled: boolean) => void
  secondCarStatus: SecondCarStatus
  setSecondCarStatus: (status: SecondCarStatus) => void
  chestLayer: ChestLayer | null
  setChestLayer: (layer: ChestLayer | null) => void
  chestDataUrl: string | null
  setChestDataUrl: (url: string | null) => void
  studio: boolean
  lockedBackground: LockedBackground | null
}

interface LockedBackground {
  src: string
  name: string
}

type MockupTextDragStart = (xPct: number, yPct: number) => ((dxPct: number, dyPct: number) => void) | null

const CustomizerContext = createContext<CustomizerContextValue | null>(null)

export function CustomizerProvider({
  children,
  studio = false,
  lockedBackground = null,
}: {
  children: ReactNode
  studio?: boolean
  lockedBackground?: LockedBackground | null
}) {
  const [artworkUrl, setArtworkUrl] = useState<string | null>(null)
  const [compositeDataUrl, setCompositeDataUrl] = useState<string | null>(null)
  const [textOnlyDataUrl, setTextOnlyDataUrl] = useState<string | null>(null)
  const [cornersOnlyDataUrl, setCornersOnlyDataUrl] = useState<string | null>(null)
  const [otherCornersDataUrl, setOtherCornersDataUrl] = useState<string | null>(null)
  const [logosReady, setLogosReady] = useState(true)
  const [productType, updateProductType] = useState('t-shirt')
  const [mockupPlacement, setMockupPlacementRaw] = useState<MockupPlacement>({
    xPct: 0.5,
    yPct: 0.5,
    scale: 1,
  })
  const [generationStatus, setGenerationStatus] = useState<'idle' | 'running' | 'done' | 'error'>('idle')
  const [tshirtBaseImage, setTshirtBaseImage] = useState<string | null>(null)
  const [selectedColorHex, setSelectedColorHex] = useState<string | null>(null)
  const [selectedColorTitle, setSelectedColorTitle] = useState<string | null>(null)
  const [selectedSizeTitle, setSelectedSizeTitle] = useState<string | null>(null)
  const [mockupThumbnailUrl, setMockupThumbnailUrl] = useState<string | null>(null)
  const [artworkSide, updateArtworkSide] = useState<ArtworkSide>('front')
  const [mockupViewSide, setMockupViewSide] = useState<ArtworkSide>('front')
  const [mockupBaseNaturalWidth, setMockupBaseNaturalWidth] = useState<number | null>(null)
  const [mockupBaseNaturalHeight, setMockupBaseNaturalHeight] = useState<number | null>(null)
  const [downloadArtworkEnabled, setDownloadArtworkEnabled] = useState(false)
  const [artworkHasExtras, setArtworkHasExtras] = useState(false)
  const [oppositeSideHasContent, setOppositeSideHasContent] = useState(false)
  const [illustrationMode, setIllustrationMode] = useState<IllustrationMode>(null)
  const [customerPhotoDataUrl, setCustomerPhotoDataUrl] = useState<string | null>(null)
  const [largeCarPhotoDataUrl, setLargeCarPhotoDataUrl] = useState<string | null>(null)
  const [customerNotes, setCustomerNotes] = useState('')
  const [designerBackgroundUrl, setDesignerBackgroundUrl] = useState<string | null>(null)
  const [designerSpec, setDesignerSpec] = useState<DesignerSpec | null>(null)
  const [aiArtworkUrl, setAiArtworkUrl] = useState<string | null>(null)
  const [designerIncludeSourceFiles, setDesignerIncludeSourceFiles] = useState(false)
  const [designerPriority, setDesignerPriority] = useState(false)
  const [customersCornerOptIn, setCustomersCornerOptIn] = useState(false)
  const [carGenerationId, setCarGenerationId] = useState<string | null>(null)
  const [carRotation, setCarRotation] = useState(0)
  const [carGenerating, setCarGenerating] = useState(false)
  const [mockupTextDragStart, setMockupTextDragStartState] = useState<MockupTextDragStart | null>(null)
  const setMockupTextDragStart = useCallback((start: MockupTextDragStart | null) => {
    setMockupTextDragStartState(() => start)
  }, [])
  const [mockupGestures, setMockupGestures] = useState<MockupGestureController | null>(null)
  const [gestureTargetId, setGestureTargetId] = useState<string | null>(null)
  const [gestureGuideOpen, setGestureGuideOpen] = useState(false)
  const [liveComposite] = useState(createLiveCompositeHub)
  const [twoCar, setTwoCar] = useState(false)
  const [secondCarStatus, setSecondCarStatus] = useState<SecondCarStatus>('off')
  const [chestLayer, setChestLayer] = useState<ChestLayer | null>(null)
  const [chestDataUrl, setChestDataUrl] = useState<string | null>(null)

  const setProductType = useCallback((next: string) => {
    if (next === productType) return
    updateProductType(next)
    setMockupPlacementRaw((prev) => ({ ...prev, scale: 1, yPct: 0.5 }))
  }, [productType])

  const setArtworkSide = useCallback((next: ArtworkSide) => {
    if (next === artworkSide) return
    updateArtworkSide(next)
    setMockupViewSide(next)
  }, [artworkSide])

  const setMockupPlacement = useCallback((p: MockupPlacement) => {
    setMockupPlacementRaw({
      xPct: Math.min(1, Math.max(0, p.xPct)),
      yPct: Math.min(1, Math.max(0, p.yPct)),
      scale: Math.min(2, Math.max(0.1, p.scale)),
    })
  }, [])

  const setMockupBaseNaturalSize = useCallback((size: { width: number; height: number } | null) => {
    setMockupBaseNaturalWidth(size?.width ?? null)
    setMockupBaseNaturalHeight(size?.height ?? null)
  }, [])

  return (
    <CustomizerContext.Provider
      value={{
        artworkUrl,
        setArtworkUrl,
        compositeDataUrl,
        setCompositeDataUrl,
        textOnlyDataUrl,
        setTextOnlyDataUrl,
        cornersOnlyDataUrl,
        setCornersOnlyDataUrl,
        otherCornersDataUrl,
        setOtherCornersDataUrl,
        logosReady,
        setLogosReady,
        mockupPlacement,
        setMockupPlacement,
        generationStatus,
        setGenerationStatus,
        tshirtBaseImage,
        setTshirtBaseImage,
        productType,
        setProductType,
        selectedColorHex,
        setSelectedColorHex,
        selectedColorTitle,
        setSelectedColorTitle,
        selectedSizeTitle,
        setSelectedSizeTitle,
        mockupThumbnailUrl,
        setMockupThumbnailUrl,
        artworkSide,
        setArtworkSide,
        mockupViewSide,
        setMockupViewSide,
        mockupBaseNaturalWidth,
        mockupBaseNaturalHeight,
        setMockupBaseNaturalSize,
        downloadArtworkEnabled,
        setDownloadArtworkEnabled,
        artworkHasExtras,
        setArtworkHasExtras,
        oppositeSideHasContent,
        setOppositeSideHasContent,
        illustrationMode,
        setIllustrationMode,
        customerPhotoDataUrl,
        setCustomerPhotoDataUrl,
        largeCarPhotoDataUrl,
        setLargeCarPhotoDataUrl,
        customerNotes,
        setCustomerNotes,
        designerBackgroundUrl,
        setDesignerBackgroundUrl,
        designerSpec,
        setDesignerSpec,
        aiArtworkUrl,
        setAiArtworkUrl,
        designerIncludeSourceFiles,
        setDesignerIncludeSourceFiles,
        designerPriority,
        setDesignerPriority,
        customersCornerOptIn,
        setCustomersCornerOptIn,
        carGenerationId,
        setCarGenerationId,
        carRotation,
        setCarRotation,
        carGenerating,
        setCarGenerating,
        mockupTextDragStart,
        setMockupTextDragStart,
        mockupGestures,
        setMockupGestures,
        gestureTargetId,
        setGestureTargetId,
        gestureGuideOpen,
        setGestureGuideOpen,
        liveComposite,
        twoCar,
        setTwoCar,
        secondCarStatus,
        setSecondCarStatus,
        chestLayer,
        setChestLayer,
        chestDataUrl,
        setChestDataUrl,
        studio,
        lockedBackground,
      }}
    >
      {children}
    </CustomizerContext.Provider>
  )
}

export function useCustomizer() {
  const ctx = useContext(CustomizerContext)
  if (!ctx) throw new Error('useCustomizer must be used within CustomizerProvider')
  return ctx
}
