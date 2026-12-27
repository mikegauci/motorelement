'use client'
/* eslint-disable @next/next/no-img-element */

import { useState, useRef, useEffect, useLayoutEffect, useMemo, useCallback } from 'react'
import styles from './styles'
import {
  SESSION_KEY,
  PENDING_GENERATION_KEY,
  PENDING_BACKGROUND_KEY,
  BACKGROUND_PRESETS,
  CUSTOM_BACKGROUND_NEW,
  CUSTOM_BACKGROUND_PREFIX,
  TEXT_FONTS,
  resolveCornerLogoPresetSrc,
  resolveDesignerPlaceholderUrl,
  findBackgroundPreset,
  cornerBadge,
  getCornerLogoPresetLabel,
  BADGE_PRESET_PREFIX,
  FLAG_PRESET_PREFIX,
  isRealBackgroundUrl,
  getMockupPrintZone,
} from './constants'
import {
  readFileAsDataUrl,
  compressImageDataUrl,
  fetchUrlAsDataUrl,
  getPrintZoneCornerTextPosition,
  createPrintZoneCornerImage,
  allowedImageCorner,
  clampCornerImageSizePct,
} from './helpers'
import type { FontOption, PrintZoneCorner, PrintZoneCornerImage } from './types'

import VehicleInputForm from './VehicleInputForm'
import IllustrationChoice from './IllustrationChoice'
import StepSection, { type StepState } from '@/components/shop/product/StepSection'
import { CAR_PHOTO_INPUT_ID, MOCKUP_ANCHOR_ID, PRODUCT_STEPS, productStepStatus } from '@/components/shop/product/steps'
import BackgroundPresets, { type CornerBadgeControls } from './BackgroundPresets'
import LockedBackgroundNote from './LockedBackgroundNote'
import CompositeEditor from './CompositeEditor'
import TextLayerEditor from './TextLayerEditor'
import TextOverlayToggle from './TextOverlayToggle'
import TextPlacementSelector from './TextPlacementSelector'
import ArtworkPositionSelector from './ArtworkPositionSelector'
import SideDesigner, { type DesignAddition, type DesignItem, type DesignItemId } from './SideDesigner'
import LogoPanel from './LogoPanel'
import SecondCarPanel from './SecondCarPanel'
import { buildChestPreview, freeLogoCorner, type ChestLayer } from './chestLayer'
import {
  SMALL_TEXT_SIZE_PCT,
  contentBySide,
  createSideLogos,
  defaultTextYPct,
  forDesigner,
  hasLogo,
  hasText,
  logoSlot,
  placeLayers,
  snapToCorner,
  swapSides,
  withSmallCar,
  withoutSmallCar,
  type PlacedItems,
} from './sideContent'
import DownloadArtworkSection from './DownloadArtworkSection'
import DesignerYesNoSection from './DesignerYesNoSection'
import MockupPreviewModal from './MockupPreviewModal'
import GestureGuide from './GestureGuide'
import CollapsibleTweak from './parts/CollapsibleTweak'
import ProductHelpLink from '@/components/shop/product/ProductHelpLink'

import { useCustomizer, type ArtworkSide, type SecondCarStatus } from './CustomizerContext'
import { useTextLayers } from '@/hooks/useTextLayers'
import { useCarTags } from '@/hooks/useCarTags'
import { rankPresetIds, suggestedEmblems, textDefaultsFor } from '@/lib/shop/recommendations'
import { isFrontOnlyProduct, isWallArt } from '@/lib/shop/wallArt'
import { fitPlacementToContent } from './wallArtFit'
import { transparentRevision, useCarGeneration } from '@/hooks/useCarGeneration'
import { useSecondCar, type SecondCarSnapshot } from '@/hooks/useSecondCar'
import { useOffloadedImages } from '@/hooks/useOffloadedImages'
import GenerationGate, { GenerationAllowance } from './GenerationGate'
import { useBackgroundGeneration } from '@/hooks/useBackgroundGeneration'
import { useCompositeCanvas } from '@/hooks/useCompositeCanvas'
import { useMockupGestureController } from '@/hooks/useMockupGestureController'
import { useSession } from '@/hooks/useSession'
import { formatOppositeSideFee, oppositeSideEligible, otherSide } from '@/lib/shop/oppositeSide'
import {
  formatDesignerSourceFilesPrice,
  formatDesignerPriorityPrice,
} from '@/lib/shop/designerAddons'

const DEFAULT_LOGO_SIZE_PCT = createPrintZoneCornerImage().sizePct

export default function ProductCustomizer() {
  const {
    mockupThumbnailUrl,
    setMockupThumbnailUrl,
    setCarGenerationId,
    mockupViewSide,
    setMockupViewSide,
    twoCar,
    setTwoCar,
    setSecondCarStatus,
    setChestLayer,
    setChestDataUrl,
    artworkUrl,
    artworkSide,
    setArtworkSide,
    textPlacement,
    setTextPlacement,
    setArtworkUrl,
    setTextOnlyDataUrl,
    setCornersOnlyDataUrl,
    setOtherCornersDataUrl,
    compositeDataUrl,
    setCompositeDataUrl,
    setGenerationStatus,
    productType,
    mockupPlacement,
    setMockupPlacement,
    mockupBaseNaturalWidth,
    mockupBaseNaturalHeight,
    selectedColorTitle,
    selectedColorHex,
    selectedSizeTitle,
    downloadArtworkEnabled,
    setDownloadArtworkEnabled,
    setArtworkHasExtras,
    setOppositeSideHasContent,
    illustrationMode,
    setIllustrationMode,
    setCustomerPhotoDataUrl, setLargeCarPhotoDataUrl,
    setCustomerNotes: setContextCustomerNotes,
    setDesignerBackgroundUrl,
    setDesignerRequestedText,
    setDesignerTextCorner,
    setDesignerCornerImageUrl,
    setDesignerCornerImageLabel,
    setDesignerCornerImageSide,
    aiArtworkUrl,
    setAiArtworkUrl,
    studio,
    designerIncludeSourceFiles,
    setDesignerIncludeSourceFiles,
    designerPriority,
    setDesignerPriority,
    customersCornerOptIn,
    setCustomersCornerOptIn,
    setCarGenerating,
    carGenerationId,
    tshirtBaseImage,
    setMockupTextDragStart,
    lockedBackground,
  } = useCustomizer()

  // ---- Vehicle input state (owned by this component) ----
  const [customerNotes, setCustomerNotes] = useState('')
  const [carImageDataUrl, setCarImageDataUrl] = useState<string | null>(null)
  const [carImagePreview, setCarImagePreview] = useState<string | null>(null)
  const [vehicleLocked, setVehicleLocked] = useState(false)
  const [composedPromptNotes, setComposedPromptNotes] = useState('')
  const [tweakNotes, setTweakNotes] = useState('')

  // ---- Background selection state ----
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(null)
  const [customBackgroundImageDataUrl, setCustomBackgroundImageDataUrl] = useState<string | null>(null)
  const [customBackgroundImagePreview, setCustomBackgroundImagePreview] = useState<string | null>(null)
  const [customBackgroundValue, setCustomBackgroundValue] = useState('')
  const [isVehicleTweakOpen, setIsVehicleTweakOpen] = useState(false)
  const [isDesignerHandoffOpen, setIsDesignerHandoffOpen] = useState(false)
  const [isBackgroundTweakOpen, setIsBackgroundTweakOpen] = useState(false)
  const [carStepExpanded, setCarStepExpanded] = useState(false)

  // ---- Composite position state ----
  const [carAdjustXPct, setCarAdjustXPct] = useState(0)
  const [carAdjustYPct, setCarAdjustYPct] = useState(0)
  const [carScale, setCarScale] = useState(1)
  const [compositionZoom, setCompositionZoom] = useState(1)
  const [bgScale, setBgScale] = useState(1)

  // ---- UI state ----
  const [desktopDragEnabled, setDesktopDragEnabled] = useState(false)
  const [showPreviewModal, setShowPreviewModal] = useState(false)
  const [mobileDockDismissed, setMobileDockDismissed] = useState(false)
  const [adjustCompositionInView, setAdjustCompositionInView] = useState(false)
  const [customFontOptions, setCustomFontOptions] = useState<FontOption[]>([])
  const [addTextEnabled, setAddTextEnabled] = useState(false)
  const [openItem, setOpenItem] = useState<DesignItemId | null>('background')
  const [choosingLogoOn, setChoosingLogoOn] = useState<ArtworkSide | null>(null)
  const [printZoneCornerImage, setPrintZoneCornerImage] = useState<PrintZoneCornerImage>(() => createPrintZoneCornerImage())
  const [sideLogos, setSideLogos] = useState(createSideLogos)
  const carFileRef = useRef<HTMLInputElement>(null)
  const illustrationFileRef = useRef<HTMLInputElement>(null)
  const customBackgroundFileRef = useRef<HTMLInputElement>(null)
  const cornerImageFileRef = useRef<HTMLInputElement>(null)
  const loadedCustomFontFamiliesRef = useRef(new Set<string>())
  const mobileDockTouchStartXRef = useRef<number | null>(null)
  const mobileDockDidSwipeRef = useRef(false)

  const availableFontOptions = customFontOptions.length > 0 ? customFontOptions : TEXT_FONTS

  // ---- Hooks ----
  const textSide = textPlacement === 'opposite'
    ? (artworkSide === 'front' ? 'back' : 'front')
    : artworkSide
  const textDefaults = useMemo(
    () => textDefaultsFor({
      garmentColorHex: selectedColorHex,
      textOnArtworkSide: illustrationMode !== 'designer' || textPlacement === 'same',
      textSide,
    }),
    [selectedColorHex, illustrationMode, textPlacement, textSide]
  )
  const textLayerHook = useTextLayers(availableFontOptions, textDefaults)
  const carTags = useCarTags(lockedBackground ? null : carGenerationId)
  const recommendedPresetIds = useMemo(
    () => rankPresetIds(BACKGROUND_PRESETS.map((p) => p.id), carTags),
    [carTags]
  )
  const recommendedEmblemIds = useMemo(() => {
    const { flag, badge } = suggestedEmblems(carTags)
    return [
      ...(flag ? [`${FLAG_PRESET_PREFIX}${flag}`] : []),
      ...(badge ? [`${BADGE_PRESET_PREFIX}${badge}`] : []),
    ]
  }, [carTags])
  const twoSided = !isFrontOnlyProduct(productType)
  const currentSide: ArtworkSide = twoSided ? mockupViewSide : 'front'
  const designerHasLogo = hasLogo(printZoneCornerImage)
  const designerHasText = addTextEnabled && hasText(textLayerHook.textLayers)

  const carGen = useCarGeneration({
    carImageDataUrl, customerNotes,
    vehicleLocked, setVehicleLocked, composedPromptNotes, setComposedPromptNotes,
    tweakNotes, setTweakNotes,
  })
  const firstRevision = useMemo(
    () => transparentRevision(carGen.revisions, carGen.viewIndex),
    [carGen.revisions, carGen.viewIndex]
  )
  const firstCarUrl = firstRevision?.url ?? null
  const second = useSecondCar(firstCarUrl)
  const sides = useMemo(
    () => contentBySide({
      layers: textLayerHook.textLayers,
      logos: sideLogos,
      textSide,
      frontOnly: !twoSided,
      chestCorner: twoCar ? second.chestCorner : null,
    }),
    [textLayerHook.textLayers, sideLogos, textSide, twoSided, twoCar, second.chestCorner]
  )
  const currentTexts = sides[currentSide].texts
  const currentLogo = sides[currentSide].logo
  const activeText =
    currentTexts.find((layer) => layer.id === textLayerHook.selectedTextLayerId) ?? currentTexts[0] ?? null
  const farSide = otherSide(artworkSide)

  const bgGen = useBackgroundGeneration({
    customBackgroundImageDataUrl, customBackgroundValue,
    setCustomBackgroundImageDataUrl, setCustomBackgroundImagePreview,
    setCustomBackgroundValue, setSelectedPresetId, customBackgroundFileRef,
  })

  // ---- Derived state ----
  const baseReady = !!carImageDataUrl && !carGen.running
  const canRun = vehicleLocked ? baseReady && !!tweakNotes.trim() : baseReady
  const isRunning = carGen.status === 'running'
  const isDone = carGen.status === 'done'
  const isDesignerMode = illustrationMode === 'designer'
  const showResults =
    !isDesignerMode &&
    (isRunning || carGen.status.startsWith('error') || carGen.revisions.length > 0)
  const viewingUrl = carGen.revisions.length > 0 ? carGen.revisions[carGen.viewIndex]?.url : null
  const hasTransparentRevision = carGen.revisions.some((r) => r.transparent)

  const twoCarAllowed = oppositeSideEligible(productType) && !lockedBackground && !isDesignerMode
  const secondCarRunning = twoCar && second.gen.running
  const secondOnBack = twoCar && second.firstOnChest

  useEffect(() => {
    if (twoCar && !twoCarAllowed) setTwoCar(false)
  }, [twoCar, twoCarAllowed, setTwoCar])

  useEffect(() => {
    setCarGenerating(carGen.running || secondCarRunning)
  }, [carGen.running, secondCarRunning, setCarGenerating])

  const firstArtworkUrl = firstCarUrl ?? carGen.revisions[carGen.revisions.length - 1]?.url ?? null
  const firstGenerationId = (firstRevision ?? carGen.revisions[carGen.revisions.length - 1])?.generationId ?? null
  const mainArtworkUrl = secondOnBack ? second.carUrl : firstArtworkUrl
  const mainGenerationId = secondOnBack && !second.sameAsFirst ? second.generationId : firstGenerationId
  useEffect(() => {
    if (isDesignerMode) return
    setArtworkUrl(mainArtworkUrl)
    setCarGenerationId(mainGenerationId)
    if (!mainArtworkUrl) setMockupThumbnailUrl(null)
    if (firstArtworkUrl) {
      setGenerationStatus('done')
      return
    }
    setGenerationStatus(isRunning ? 'running' : 'idle')
  }, [
    isDesignerMode,
    mainArtworkUrl,
    mainGenerationId,
    firstArtworkUrl,
    isRunning,
    setArtworkUrl,
    setCarGenerationId,
    setGenerationStatus,
    setMockupThumbnailUrl,
  ])

  const [mockupInView, setMockupInView] = useState(true)
  useEffect(() => {
    if (!carGen.running) return
    const el = document.getElementById(MOCKUP_ANCHOR_ID)
    if (!el) return
    const observer = new IntersectionObserver(
      ([entry]) => setMockupInView(entry.isIntersecting),
      { threshold: 0.3 },
    )
    observer.observe(el)
    return () => {
      observer.disconnect()
      setMockupInView(true)
    }
  }, [carGen.running])

  useEffect(() => {
    setContextCustomerNotes(customerNotes)
  }, [customerNotes, setContextCustomerNotes])

  useEffect(() => {
    setCustomerPhotoDataUrl(carImageDataUrl)
  }, [carImageDataUrl, setCustomerPhotoDataUrl])

  const largeCarPhoto = twoCar && second.firstOnChest && !second.sameAsFirst ? second.photo : carImageDataUrl
  useEffect(() => {
    setLargeCarPhotoDataUrl(largeCarPhoto)
  }, [largeCarPhoto, setLargeCarPhotoDataUrl])

  useEffect(() => {
    if (!isFrontOnlyProduct(productType)) return
    if (artworkSide === 'back') moveCar('front')
    setTextPlacement('same')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productType, artworkSide, setTextPlacement])

  useEffect(() => {
    if (illustrationMode !== 'designer') return
    setArtworkUrl(resolveDesignerPlaceholderUrl(selectedColorTitle))
    setGenerationStatus('done')
    if (!vehicleLocked) setVehicleLocked(true)
  }, [illustrationMode, vehicleLocked, selectedColorTitle, setArtworkUrl, setGenerationStatus])

  useEffect(() => {
    if (vehicleLocked && illustrationMode === null && carGen.revisions.length === 0 && !carGen.running) {
      setVehicleLocked(false)
    }
  }, [vehicleLocked, illustrationMode, carGen.revisions.length, carGen.running])

  useEffect(() => {
    if (illustrationMode === 'ai' || carGen.revisions.length > 0 || carGen.running) {
      if (illustrationMode !== 'ai' && illustrationMode !== 'designer') {
        setIllustrationMode('ai')
      }
    }
  }, [carGen.revisions.length, carGen.running, illustrationMode, setIllustrationMode])

  const transparentCarUrlForPreset = secondOnBack ? second.carUrl : firstCarUrl

  const lockedPreset = useMemo(
    () =>
      lockedBackground
        ? BACKGROUND_PRESETS.find((p) => p.src === lockedBackground.src) ?? {
            id: 'drop-background',
            name: lockedBackground.name,
            src: lockedBackground.src,
          }
        : null,
    [lockedBackground]
  )
  const selectedPreset = lockedPreset ?? findBackgroundPreset(selectedPresetId, selectedColorTitle)
  const isCustomSavedSelection =
    !lockedPreset &&
    typeof selectedPresetId === 'string' &&
    selectedPresetId.startsWith(CUSTOM_BACKGROUND_PREFIX) &&
    selectedPresetId !== CUSTOM_BACKGROUND_NEW
  const selectedCustomBg = isCustomSavedSelection ? bgGen.savedCustomBackgrounds.find((bg) => bg.id === selectedPresetId) ?? null : null
  const selectedBackgroundSrc = isCustomSavedSelection ? selectedCustomBg?.resultUrl ?? null : selectedPreset?.src ?? null
  const selectedBackgroundIsCustom = isCustomSavedSelection
  const showCustomPanel = selectedPresetId === CUSTOM_BACKGROUND_NEW
  const backgroundControlsLocked = bgGen.customBackgroundGenerating
  const canGenerateCustomBackground = !!customBackgroundValue.trim() && !bgGen.customBackgroundGenerating && !bgGen.customBackgroundRemoving

  useEffect(() => {
    if (!isDesignerMode) {
      setDesignerBackgroundUrl(null)
      return
    }
    setDesignerBackgroundUrl(
      isRealBackgroundUrl(selectedBackgroundSrc) ? selectedBackgroundSrc : null
    )
  }, [isDesignerMode, selectedBackgroundSrc, setDesignerBackgroundUrl])

  useEffect(() => {
    if (!isDesignerMode) return
    if (!addTextEnabled) {
      setDesignerRequestedText('')
      setDesignerTextCorner(null)
      return
    }
    const texts = textLayerHook.textLayers
      .map((layer) => layer.text.trim())
      .filter(Boolean)
    setDesignerRequestedText(texts.join('\n'))

    const corners: string[] = []
    for (const layer of textLayerHook.textLayers) {
      if (!layer.printZoneCorner) continue
      corners.push(layer.printZoneCorner)
    }
    setDesignerTextCorner(corners.length ? corners.join('; ') : null)
  }, [
    isDesignerMode,
    addTextEnabled,
    textLayerHook.textLayers,
    setDesignerRequestedText,
    setDesignerTextCorner,
  ])

  useEffect(() => {
    if (!isDesignerMode) {
      setDesignerCornerImageUrl(null)
      setDesignerCornerImageLabel(null)
      setDesignerCornerImageSide(null)
      return
    }
    if (!printZoneCornerImage.enabled || !printZoneCornerImage.src) {
      setDesignerCornerImageUrl(null)
      setDesignerCornerImageLabel(null)
      setDesignerCornerImageSide(null)
      return
    }
    setDesignerCornerImageUrl(printZoneCornerImage.src)
    setDesignerCornerImageSide(printZoneCornerImage.side)
    const presetLabel = printZoneCornerImage.presetId
      ? getCornerLogoPresetLabel(printZoneCornerImage.presetId)
      : null
    const source = presetLabel
      ? `${presetLabel} preset`
      : 'Uploaded image'
    setDesignerCornerImageLabel(`${source} @ ${printZoneCornerImage.corner}`)
  }, [
    isDesignerMode,
    printZoneCornerImage.side,
    printZoneCornerImage.enabled,
    printZoneCornerImage.src,
    printZoneCornerImage.presetId,
    printZoneCornerImage.corner,
    setDesignerCornerImageUrl,
    setDesignerCornerImageLabel,
    setDesignerCornerImageSide,
  ])

  useLayoutEffect(() => {
    const onCarSide = sides[artworkSide]
    const onFarSide = sides[farSide]
    setArtworkHasExtras(!!selectedBackgroundSrc || hasText(onCarSide.texts) || hasLogo(onCarSide.logo))
    setOppositeSideHasContent(!twoCar && (hasText(onFarSide.texts) || hasLogo(onFarSide.logo)))
  }, [sides, artworkSide, farSide, twoCar, selectedBackgroundSrc, setArtworkHasExtras, setOppositeSideHasContent])

  const composite = useCompositeCanvas({
    transparentCarUrlForPreset: isDesignerMode ? null : transparentCarUrlForPreset,
    selectedBackgroundSrc, selectedBackgroundIsCustom,
    selectedPreset, isCustomSavedSelection, selectedCustomBg,
    carAdjustXPct, setCarAdjustXPct, carAdjustYPct, setCarAdjustYPct,
    carScale, compositionZoom, setCompositionZoom, bgScale,
    sides, otherSideHasCar: twoCar,
    selectedTextLayerId: activeText?.id ?? null,
    updateTextLayer: textLayerHook.updateTextLayer,
    backgroundControlsLocked, showResults, desktopDragEnabled,
    artworkSide, productType, mockupPlacement,
    mockupBaseNaturalWidth, mockupBaseNaturalHeight, sizeTitle: selectedSizeTitle,
  })

  const chestCarUrl = twoCar ? (second.firstOnChest ? firstCarUrl : second.carUrl) : null
  const chestContent = twoCar ? sides.front : null
  const chestLayer = useMemo<ChestLayer | null>(
    () =>
      chestCarUrl && chestContent
        ? {
            carUrl: chestCarUrl,
            corner: second.chestCorner,
            sizePct: second.chestSizePct,
            logo: hasLogo(chestContent.logo) ? chestContent.logo : null,
            texts: chestContent.texts,
          }
        : null,
    [chestCarUrl, second.chestCorner, second.chestSizePct, chestContent]
  )
  const [chestPreview, setChestPreview] = useState<{ layer: ChestLayer; url: string } | null>(null)
  useEffect(() => {
    if (!chestLayer) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      buildChestPreview(chestLayer, productType)
        .then((url) => {
          if (!cancelled) setChestPreview({ layer: chestLayer, url })
        })
        .catch((err) => console.error('Could not draw the front car', err))
    }, 80)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [chestLayer, productType])

  const secondCarStatus: SecondCarStatus = !twoCar
    ? 'off'
    : second.gen.running
      ? 'running'
      : !second.carUrl
        ? 'needed'
        : chestPreview?.layer === chestLayer && composite.paintedCarUrl === transparentCarUrlForPreset
          ? 'ready'
          : 'preparing'
  useEffect(() => {
    setSecondCarStatus(secondCarStatus)
    setChestLayer(chestLayer)
    setChestDataUrl(chestLayer ? chestPreview?.url ?? null : null)
  }, [secondCarStatus, chestLayer, chestPreview, setSecondCarStatus, setChestLayer, setChestDataUrl])

  const storedRevisions = useOffloadedImages(
    twoCar,
    useMemo(
      () => [...carGen.revisions, ...second.gen.revisions],
      [carGen.revisions, second.gen.revisions]
    )
  )

  const wallArtContentKey =
    isWallArt(productType) && !isDesignerMode && transparentCarUrlForPreset
      ? `${transparentCarUrlForPreset}|${selectedBackgroundSrc ?? ''}`
      : null
  const wallArtFitRef = useRef<{ contentKey: string | null; staleComposite: string | null; fittedKey: string | null }>({
    contentKey: null,
    staleComposite: null,
    fittedKey: null,
  })
  const compositeDataUrlRef = useRef<string | null>(null)
  const fittedArtworkYPctRef = useRef<number | null>(null)

  useEffect(() => {
    wallArtFitRef.current.contentKey = wallArtContentKey
    wallArtFitRef.current.staleComposite = compositeDataUrlRef.current
  }, [wallArtContentKey])

  useEffect(() => {
    compositeDataUrlRef.current = compositeDataUrl
    const state = wallArtFitRef.current
    if (!wallArtContentKey || !compositeDataUrl) return
    if (state.contentKey !== wallArtContentKey || compositeDataUrl === state.staleComposite) return
    const fitKey = `${wallArtContentKey}|${selectedSizeTitle ?? ''}`
    if (state.fittedKey === fitKey) return
    let cancelled = false
    fitPlacementToContent(
      compositeDataUrl,
      getMockupPrintZone(productType, 'front', selectedSizeTitle),
      mockupBaseNaturalWidth ?? 1,
      mockupBaseNaturalHeight ?? 1,
    ).then((placement) => {
      if (cancelled || !placement) return
      state.fittedKey = fitKey
      fittedArtworkYPctRef.current = placement.yPct
      setMockupPlacement(placement)
    }).catch(() => {})
    return () => {
      cancelled = true
    }
  }, [
    wallArtContentKey,
    compositeDataUrl,
    selectedSizeTitle,
    productType,
    mockupBaseNaturalWidth,
    mockupBaseNaturalHeight,
    setMockupPlacement,
  ])

  function getPrintZoneCornerPosition(corner: PrintZoneCorner) {
    const width = 2048
    const height = width + Math.ceil(width * 0.22)
    return getPrintZoneCornerTextPosition(width, height, corner, {
      productType,
      side: isDesignerMode ? textSide : currentSide,
      placement: mockupPlacement,
      mockupBaseNaturalWidth,
      mockupBaseNaturalHeight,
      sizeTitle: selectedSizeTitle,
    })
  }

  useMockupGestureController({
    enabled: !isDesignerMode && !!transparentCarUrlForPreset && !backgroundControlsLocked,
    getGeometry: composite.getGestureGeometry,
    artworkSide,
    viewSide: currentSide,
    sides,
    carAdjustYPct,
    setCarAdjustXPct,
    setCarAdjustYPct,
    carScale,
    setCarScale,
    compositionZoom,
    bgScale,
    setBgScale,
    hasBackground: !!selectedBackgroundSrc,
    mockupPlacement,
    setMockupPlacement,
    defaultArtworkYPct: isWallArt(productType) ? fittedArtworkYPctRef.current ?? 0.5 : 0.5,
    updateTextLayer: textLayerHook.updateTextLayer,
    selectedTextLayerId: activeText?.id ?? null,
    setSelectedTextLayerId: textLayerHook.setSelectedTextLayerId,
    defaultTextYPct: defaultTextYPct(currentSide, artworkSide),
    updateLogo: (patch) => updateLogo(currentSide, patch),
  })

  const mobileResultDockSrc = mockupThumbnailUrl || (twoCar ? null : viewingUrl)
  const forceDockForComposition = adjustCompositionInView
  const beginTextDragRef = useRef(composite.beginTextDragAt)
  beginTextDragRef.current = composite.beginTextDragAt
  const textDragEnabled = !isDesignerMode && !!activeText && !backgroundControlsLocked
  useEffect(() => {
    if (!textDragEnabled) {
      setMockupTextDragStart(null)
      return
    }
    setMockupTextDragStart((xPct, yPct) => beginTextDragRef.current(xPct, yPct))
    return () => setMockupTextDragStart(null)
  }, [textDragEnabled, setMockupTextDragStart])

  const generatingDockVisible = carGen.running && !isDesignerMode && !mockupInView
  const mobileDockVisible = carGen.running
    ? generatingDockVisible
    : !!mobileResultDockSrc &&
      (forceDockForComposition || (composite.showMobileResultDock && !mobileDockDismissed))

  const handleAdjustCompositionInView = useCallback((inView: boolean) => {
    setAdjustCompositionInView(inView)
  }, [])

  // ---- Session ----
  const { sessionRestored } = useSession(
    {
      customerNotes,
      carImageDataUrl, carImagePreview,
      revisions: storedRevisions(carGen.revisions), viewIndex: carGen.viewIndex,
      vehicleLocked, composedPromptNotes, tweakNotes, selectedPresetId,
      savedCustomBackgrounds: bgGen.savedCustomBackgrounds,
      customBackgroundImageDataUrl, customBackgroundImagePreview, customBackgroundValue,
      carAdjustXPct, carAdjustYPct, carScale, compositionZoom, bgScale,
      textLayers: textLayerHook.textLayers, selectedTextLayerId: textLayerHook.selectedTextLayerId,
      printZoneCornerImage,
      sideLogos,
      artworkSide,
      addTextEnabled,
      textPlacement,
      illustrationMode,
      aiArtworkUrl,
      designerIncludeSourceFiles,
      designerPriority,
      secondCar: {
        enabled: twoCar,
        firstOnChest: second.firstOnChest,
        chestCorner: second.chestCorner,
        chestSizePct: second.chestSizePct,
        sameAsFirst: second.sameAsFirst,
        photo: second.photo,
        notes: second.notes,
        locked: second.locked,
        composedNotes: second.composedNotes,
        tweakNotes: second.tweakNotes,
        revisions: storedRevisions(second.gen.revisions),
        viewIndex: second.gen.viewIndex,
      },
    },
    {
      setCustomerNotes,
      setCarImageDataUrl, setCarImagePreview,
      setRevisions: carGen.setRevisions, setViewIndex: carGen.setViewIndex,
      setVehicleLocked, setComposedPromptNotes, setTweakNotes, setSelectedPresetId,
      setSavedCustomBackgrounds: bgGen.setSavedCustomBackgrounds,
      setCustomBackgroundImageDataUrl, setCustomBackgroundImagePreview, setCustomBackgroundValue,
      setCarAdjustXPct, setCarAdjustYPct, setCarScale, setCompositionZoom, setBgScale,
      setTextLayers: textLayerHook.setTextLayers, setSelectedTextLayerId: textLayerHook.setSelectedTextLayerId,
      setPrintZoneCornerImage,
      setSideLogos,
      setArtworkSide,
      setAddTextEnabled,
      setTextPlacement,
      setIllustrationMode,
      setAiArtworkUrl,
      setDesignerIncludeSourceFiles,
      setDesignerPriority,
      restoreSecondCar: (value) => {
        second.restore(value)
        if ((value as Partial<SecondCarSnapshot> | null | undefined)?.enabled !== true) return
        setTwoCar(true)
        setArtworkSide('back')
        setTextPlacement('same')
      },
      setStatus: carGen.setStatus,
      resumePendingGeneration: carGen.resumePendingGeneration,
      resumePendingSecondGeneration: second.gen.resumePendingGeneration,
      resumePendingBackgroundGeneration: bgGen.resumePendingBackgroundGeneration,
    }
  )

  useEffect(() => {
    if (!sessionRestored) return
    if (addTextEnabled && textLayerHook.textLayers.length === 0) {
      textLayerHook.addTextLayer()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionRestored])

  // ---- Desktop media query ----
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 721px) and (pointer: fine)')
    const update = () => setDesktopDragEnabled(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])

  // ---- Font loading ----
  useEffect(() => {
    let cancelled = false
    fetch('/api/fonts').then((r) => r.json()).then((data) => {
      if (!cancelled && Array.isArray(data.fonts)) setCustomFontOptions(data.fonts)
    }).catch(() => { })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (!customFontOptions.length || typeof FontFace === 'undefined' || !document?.fonts) return
    let cancelled = false
      ; (async () => {
        for (const font of customFontOptions) {
          if (cancelled || !font?.value || !font?.url) continue
          if (loadedCustomFontFamiliesRef.current.has(font.value)) continue
          try {
            const ff = new FontFace(font.value, `url(${font.url})`)
            await ff.load()
            document.fonts.add(ff)
            loadedCustomFontFamiliesRef.current.add(font.value)
          } catch { /* ignore */ }
        }
        if (!cancelled) composite.compositeRenderRef.current()
      })()
    return () => { cancelled = true }
  }, [customFontOptions, composite.compositeRenderRef])

  useEffect(() => {
    if (!customFontOptions.length) return
    const allowed = new Set(availableFontOptions.map((f) => f.value))
    if (!allowed.size) return
    textLayerHook.setTextLayers((prev) => {
      let changed = false
      const next = prev.map((layer) => {
        if (allowed.has(layer.fontFamily)) return layer
        changed = true
        return { ...layer, fontFamily: availableFontOptions[0].value }
      })
      return changed ? next : prev
    })
  }, [customFontOptions, availableFontOptions, textLayerHook])

  useEffect(() => {
    if (!textLayerHook.selectedTextLayerId) return
    if (textLayerHook.textLayers.some((l) => l.id === textLayerHook.selectedTextLayerId)) return
    textLayerHook.setSelectedTextLayerId(textLayerHook.textLayers[0]?.id ?? null)
  }, [textLayerHook])

  // ---- File handlers ----
  function handleCarFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    readFileAsDataUrl(file, async (dataUrl) => {
      setCarImagePreview(dataUrl)
      try {
        const compressed = await compressImageDataUrl(dataUrl)
        setCarImageDataUrl(compressed)
        setCarImagePreview(compressed)
      } catch {
        setCarImageDataUrl(dataUrl)
      }
    })
  }

  async function handleCarImageUrl(url: string) {
    const dataUrl = await fetchUrlAsDataUrl(url)
    setCarImagePreview(dataUrl)
    try {
      const compressed = await compressImageDataUrl(dataUrl)
      setCarImageDataUrl(compressed)
      setCarImagePreview(compressed)
    } catch {
      setCarImageDataUrl(dataUrl)
    }
  }

  function handleIllustrationFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file || vehicleLocked || carGen.running) return
    readFileAsDataUrl(file, async (dataUrl) => {
      setIllustrationMode('ai')
      await carGen.seedIllustrationFromUrl(dataUrl)
    })
  }

  function handleCustomBackgroundFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    readFileAsDataUrl(file, async (dataUrl) => {
      setCustomBackgroundImagePreview(dataUrl)
      bgGen.setCustomBackgroundError('')
      setSelectedPresetId(CUSTOM_BACKGROUND_NEW)
      if (!customBackgroundValue.trim()) setCustomBackgroundValue('Use this image as reference')
      try {
        const compressed = await compressImageDataUrl(dataUrl)
        setCustomBackgroundImageDataUrl(compressed)
        setCustomBackgroundImagePreview(compressed)
      } catch {
        setCustomBackgroundImageDataUrl(dataUrl)
      }
    })
  }

  function patchedCornerImage(prev: PrintZoneCornerImage, patch: Partial<PrintZoneCornerImage>): PrintZoneCornerImage {
    return {
      ...prev,
      ...patch,
      corner: allowedImageCorner(patch.corner ?? prev.corner, patch.presetId === undefined ? prev.presetId : patch.presetId),
      sizePct: typeof patch.sizePct === 'number'
        ? clampCornerImageSizePct(patch.sizePct)
        : prev.sizePct,
    }
  }

  function updatePrintZoneCornerImage(patch: Partial<PrintZoneCornerImage>) {
    setPrintZoneCornerImage((prev) => patchedCornerImage(prev, patch))
  }

  function updateLogo(side: ArtworkSide, patch: Partial<PrintZoneCornerImage>) {
    setSideLogos((prev) => {
      const slot = logoSlot(prev, side, !twoSided)
      return { ...prev, [slot]: { ...patchedCornerImage(prev[slot], patch), side: slot } }
    })
  }

  function handleCornerImageFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    readFileAsDataUrl(file, (dataUrl) => {
      const upload = { enabled: true, src: dataUrl, presetId: null }
      if (isDesignerMode) updatePrintZoneCornerImage({ ...upload, side: null })
      else updateLogo(currentSide, upload)
    })
  }

  function applyCornerPreset(presetId: string) {
    const src = resolveCornerLogoPresetSrc(presetId, selectedColorTitle)
    if (!src) return
    updatePrintZoneCornerImage({ enabled: true, src, presetId, side: null })
  }

  function applyCornerBadge(presetId: string) {
    const badge = cornerBadge(presetId)
    if (!badge) return
    updatePrintZoneCornerImage({
      enabled: true,
      src: resolveCornerLogoPresetSrc(presetId, selectedColorTitle),
      presetId,
      side: 'front',
      sizePct: badge.sizePct,
    })
  }

  function pickLogo(presetId: string) {
    const src = resolveCornerLogoPresetSrc(presetId, selectedColorTitle)
    if (!src) return
    updateLogo(currentSide, {
      enabled: true,
      src,
      presetId,
      sizePct: cornerBadge(presetId)?.sizePct ?? DEFAULT_LOGO_SIZE_PCT,
    })
  }

  function removeLogo(side: ArtworkSide) {
    updateLogo(side, { src: null, presetId: null })
    if (cornerImageFileRef.current) cornerImageFileRef.current.value = ''
  }

  useEffect(() => {
    const recolored = (prev: PrintZoneCornerImage) => {
      if (!prev.presetId || !prev.enabled) return prev
      const src = resolveCornerLogoPresetSrc(prev.presetId, selectedColorTitle)
      return !src || src === prev.src ? prev : { ...prev, src }
    }
    setPrintZoneCornerImage(recolored)
    setSideLogos((prev) => {
      const front = recolored(prev.front)
      const back = recolored(prev.back)
      return front === prev.front && back === prev.back ? prev : { front, back }
    })
  }, [selectedColorTitle, printZoneCornerImage.presetId, printZoneCornerImage.enabled, sideLogos])

  function removePrintZoneCornerImage() {
    setPrintZoneCornerImage((prev) => ({
      ...prev,
      src: null,
      presetId: null,
      side: null,
    }))
    if (cornerImageFileRef.current) cornerImageFileRef.current.value = ''
  }

  function handleAddTextToggle(enabled: boolean) {
    setAddTextEnabled(enabled)
    if (enabled) {
      if (textLayerHook.textLayers.length === 0) textLayerHook.addTextLayer()
    } else {
      textLayerHook.resetTextLayers()
      // Without text there is nothing to place; revert so toggling back ON
      // starts from the safe default.
      setTextPlacement('same')
      setPrintZoneCornerImage((prev) => (
        prev.side === 'front' && cornerBadge(prev.presetId) ? prev : createPrintZoneCornerImage()
      ))
    }
  }

  const cornerBadgeControls: CornerBadgeControls = {
    image: printZoneCornerImage,
    feeNote: !oppositeSideEligible(productType) || artworkSide === 'front'
      ? null
      : textPlacement === 'opposite' && designerHasText
        ? 'Included in your front print.'
        : `Your artwork is on the back, so this adds a front print (${formatOppositeSideFee()}).`,
    onSelect: applyCornerBadge,
    onUpdate: updatePrintZoneCornerImage,
    onRemove: removePrintZoneCornerImage,
  }

  function placedItems(): PlacedItems {
    return { layers: placeLayers(textLayerHook.textLayers, textSide), logos: sideLogos }
  }

  function applyItems({ layers, logos }: PlacedItems) {
    textLayerHook.setTextLayers(layers)
    setSideLogos(logos)
  }

  function addText(side: ArtworkSide) {
    const small = side !== artworkSide
    const corner = !small
      ? null
      : hasLogo(sides[side].logo)
        ? sideLogos[side].corner
        : twoCar
          ? freeLogoCorner(second.chestCorner, second.chestCorner)
          : null
    textLayerHook.addTextLayer({
      side: currentTexts[0]?.side ?? side,
      start: corner
        ? { printZoneCorner: corner, fontSizePct: SMALL_TEXT_SIZE_PCT }
        : { yPct: defaultTextYPct(side, artworkSide) },
    })
    setAddTextEnabled(true)
    setOpenItem('text')
  }

  function removeText(layerId: string) {
    textLayerHook.removeTextLayer(layerId)
    if (textLayerHook.textLayers.length <= 1) setAddTextEnabled(false)
  }

  function snapTextToLogo(layerId: string) {
    const { corner } = sideLogos[logoSlot(sideLogos, currentSide, !twoSided)]
    textLayerHook.setTextLayers((prev) =>
      prev.map((layer) => (layer.id === layerId ? snapToCorner(layer, corner) : layer))
    )
  }

  function moveCar(side: ArtworkSide) {
    applyItems(swapSides(placedItems(), artworkSide))
    setArtworkSide(side)
  }

  function startTwoCars() {
    const firstMovesToChest = artworkSide === 'front'
    applyItems(withSmallCar(placedItems(), artworkSide, second.chestCorner))
    second.setFirstOnChest(firstMovesToChest)
    setTextPlacement('same')
    setArtworkSide('back')
    setTwoCar(true)
    setMockupViewSide(firstMovesToChest ? 'back' : 'front')
    setOpenItem('second')
  }

  function continueWithOneCar() {
    const side: ArtworkSide = second.firstOnChest ? 'front' : 'back'
    const items = withoutSmallCar(placedItems(), side)
    applyItems(items)
    setTwoCar(false)
    setArtworkSide(side)
    setMockupViewSide(side)
    setOpenItem('background')
    return { items, side }
  }

  // ---- Reset ----
  function reset() {
    try { sessionStorage.removeItem(SESSION_KEY) } catch { /* ignore */ }
    try { sessionStorage.removeItem(PENDING_GENERATION_KEY); sessionStorage.removeItem(PENDING_BACKGROUND_KEY) } catch { /* ignore */ }
    if (carFileRef.current) carFileRef.current.value = ''
    if (illustrationFileRef.current) illustrationFileRef.current.value = ''
    if (customBackgroundFileRef.current) customBackgroundFileRef.current.value = ''
    if (cornerImageFileRef.current) cornerImageFileRef.current.value = ''
    setCustomerNotes('')
    setCarImageDataUrl(null); setCarImagePreview(null)
    setCustomerPhotoDataUrl(null)
    setContextCustomerNotes('')
    setVehicleLocked(false); setComposedPromptNotes(''); setTweakNotes('')
    setSelectedPresetId(null)
    setCustomBackgroundImageDataUrl(null); setCustomBackgroundImagePreview(null)
    setCustomBackgroundValue('')
    setIsVehicleTweakOpen(false); setIsBackgroundTweakOpen(false)
    setIsDesignerHandoffOpen(false)
    setCarAdjustXPct(0); setCarAdjustYPct(0); setCarScale(1); setCompositionZoom(1); setBgScale(1)
    setArtworkSide('front')
    setAddTextEnabled(false)
    setPrintZoneCornerImage(createPrintZoneCornerImage())
    setSideLogos(createSideLogos())
    setTextPlacement('same')
    setDownloadArtworkEnabled(false)
    setArtworkHasExtras(false)
    setTextOnlyDataUrl(null)
    setArtworkUrl(null)
    setGenerationStatus('idle')
    setIllustrationMode(null)
    setDesignerRequestedText('')
    setDesignerTextCorner(null)
    setDesignerBackgroundUrl(null)
    setDesignerCornerImageUrl(null)
    setDesignerCornerImageLabel(null)
    setAiArtworkUrl(null)
    setDesignerIncludeSourceFiles(false)
    setDesignerPriority(false)
    setTwoCar(false)
    second.reset()
    carGen.resetCarGeneration()
    bgGen.resetBackgroundGeneration()
    textLayerHook.resetTextLayers()
  }

  function handleChooseAi() {
    if (!canRun || isDesignerMode) return
    setIllustrationMode('ai')
    carGen.runGeneration()
  }

  function handleChooseDesigner() {
    if (!canRun || carGen.running || illustrationMode === 'ai') return
    setIllustrationMode('designer')
    setAiArtworkUrl(null)
    setDesignerIncludeSourceFiles(false)
    setDesignerPriority(false)
    setVehicleLocked(true)
    setArtworkUrl(resolveDesignerPlaceholderUrl(selectedColorTitle))
    setGenerationStatus('done')
    setTextOnlyDataUrl(null)
    setDownloadArtworkEnabled(false)
    setArtworkHasExtras(false)
  }

  function handleSwitchToAi() {
    if (carGen.running || !carImageDataUrl) return

    if (carGen.revisions.length > 0) {
      textLayerHook.setTextLayers(placeLayers(textLayerHook.textLayers, textSide))
      if (designerHasLogo && !hasLogo(sideLogos.front) && !hasLogo(sideLogos.back)) {
        const side = printZoneCornerImage.side ?? textSide
        setSideLogos({ ...sideLogos, [side]: { ...printZoneCornerImage, side } })
      }
      setIllustrationMode('ai')
      setAiArtworkUrl(null)
      setDesignerIncludeSourceFiles(false)
      setDesignerPriority(false)
      setVehicleLocked(true)
      setGenerationStatus('done')
      setIsDesignerHandoffOpen(false)
      return
    }

    setIllustrationMode('ai')
    setAiArtworkUrl(null)
    setDesignerIncludeSourceFiles(false)
    setDesignerPriority(false)
    setVehicleLocked(false)
    setArtworkUrl(null)
    setGenerationStatus('idle')
    setTextOnlyDataUrl(null)
    setDesignerBackgroundUrl(null)
    setDesignerRequestedText('')
    setDesignerTextCorner(null)
    setDesignerCornerImageUrl(null)
    setDesignerCornerImageLabel(null)
    setAddTextEnabled(false)
    setTextPlacement('same')
    setPrintZoneCornerImage(createPrintZoneCornerImage())
    setSideLogos(createSideLogos())
    textLayerHook.resetTextLayers()
    setSelectedPresetId(null)
    carGen.runGeneration()
  }

  function handleSwitchToDesigner() {
    if (carGen.running || !viewingUrl) return
    const textOnlyOnFarSide = hasText(sides[farSide].texts) && !hasText(sides[artworkSide].texts)
    const carOnlyUrl =
      (!twoCar && textOnlyOnFarSide ? compositeDataUrl : null) || firstCarUrl || viewingUrl
    const { items, side: carSide } = twoCar
      ? continueWithOneCar()
      : { items: placedItems(), side: artworkSide }
    const kept = forDesigner(items, carSide)
    const logo = items.logos[kept.logoSide]
    setPrintZoneCornerImage(hasLogo(logo) ? { ...logo, side: kept.logoSide } : createPrintZoneCornerImage())
    setTextPlacement(kept.textSide === carSide ? 'same' : 'opposite')
    const needsTextPanel = hasLogo(logo) && !cornerBadge(logo.presetId)
    if (items.layers.length === 0 && needsTextPanel) textLayerHook.addTextLayer()
    setAddTextEnabled(items.layers.length > 0 || needsTextPanel)
    setAiArtworkUrl(carOnlyUrl)
    if (tweakNotes.trim()) {
      const changeNote = tweakNotes.trim()
      setCustomerNotes((prev) =>
        prev.trim()
          ? `${prev.trim()}\n\nWhat to change: ${changeNote}`
          : `What to change: ${changeNote}`
      )
      setTweakNotes('')
    }
    setIllustrationMode('designer')
    setVehicleLocked(true)
    setArtworkUrl(resolveDesignerPlaceholderUrl(selectedColorTitle))
    setCompositeDataUrl(null)
    setTextOnlyDataUrl(null)
    setCornersOnlyDataUrl(null)
    setOtherCornersDataUrl(null)
    setGenerationStatus('done')
    setDownloadArtworkEnabled(false)
    setArtworkHasExtras(false)
    setIsVehicleTweakOpen(false)
    setIsDesignerHandoffOpen(false)
  }

  function handleMobileDockTouchStart(e: React.TouchEvent<HTMLButtonElement>) {
    mobileDockTouchStartXRef.current = e.changedTouches[0]?.clientX ?? null
    mobileDockDidSwipeRef.current = false
  }

  function handleMobileDockTouchEnd(e: React.TouchEvent<HTMLButtonElement>) {
    if (forceDockForComposition) return
    const startX = mobileDockTouchStartXRef.current
    const endX = e.changedTouches[0]?.clientX
    mobileDockTouchStartXRef.current = null
    if (startX == null || endX == null) return
    const deltaX = endX - startX
    if (deltaX > 40) {
      setMobileDockDismissed(true)
      mobileDockDidSwipeRef.current = true
    }
  }

  function handleMobileDockEdgeTouchStart(e: React.TouchEvent<HTMLButtonElement>) {
    mobileDockTouchStartXRef.current = e.changedTouches[0]?.clientX ?? null
  }

  function handleMobileDockEdgeTouchEnd(e: React.TouchEvent<HTMLButtonElement>) {
    const startX = mobileDockTouchStartXRef.current
    const endX = e.changedTouches[0]?.clientX
    mobileDockTouchStartXRef.current = null
    if (startX == null || endX == null) return
    const deltaX = endX - startX
    if (deltaX < -25) {
      setMobileDockDismissed(false)
    }
  }

  // ---- JSX ----
  const stepStatus = productStepStatus({
    hasVariant: !!selectedSizeTitle,
    hasPhoto: !!carImageDataUrl,
    illustrationMode,
    hasArtwork: !!firstArtworkUrl || !!artworkUrl,
    generationRunning: carGen.running,
    secondCarStatus,
  })
  const stepState = (index: number): StepState =>
    stepStatus.done[index] ? 'done' : stepStatus.current === index ? 'current' : 'upcoming'
  const carStepCollapsed = vehicleLocked && !carStepExpanded
  const canStartFresh = vehicleLocked || illustrationMode != null || carGen.revisions.length > 0

  function renderBackgroundPresets() {
    return (
      <BackgroundPresets
        selectedPresetId={selectedPresetId} setSelectedPresetId={setSelectedPresetId}
        recommendedPresetIds={recommendedPresetIds}
        recommendedEmblemIds={recommendedEmblemIds}
        cornerBadge={isDesignerMode ? cornerBadgeControls : undefined}
        embedded={!isDesignerMode}
        garmentColorTitle={selectedColorTitle}
        garmentColorHex={selectedColorHex}
        savedCustomBackgrounds={bgGen.savedCustomBackgrounds}
        backgroundControlsLocked={backgroundControlsLocked}
        customBackgroundGenerating={bgGen.customBackgroundGenerating}
        customBackgroundElapsed={bgGen.customBackgroundElapsed}
        onCancelBackgroundGeneration={bgGen.cancelBackgroundGeneration}
        showCustomPanel={showCustomPanel}
        customBackgroundImagePreview={customBackgroundImagePreview}
        customBackgroundValue={customBackgroundValue}
        setCustomBackgroundValue={setCustomBackgroundValue}
        canGenerateCustomBackground={canGenerateCustomBackground}
        onCustomBackgroundUploadClick={() => customBackgroundFileRef.current?.click()}
        onRunCustomBackgroundGeneration={bgGen.runCustomBackgroundGeneration}
        customBackgroundError={bgGen.customBackgroundError}
        isCustomSavedSelection={isCustomSavedSelection}
        selectedCustomBg={selectedCustomBg}
        isBackgroundTweakOpen={isBackgroundTweakOpen}
        setIsBackgroundTweakOpen={setIsBackgroundTweakOpen}
        backgroundTweakNotes={bgGen.backgroundTweakNotes}
        setBackgroundTweakNotes={bgGen.setBackgroundTweakNotes}
        customBackgroundRemoving={bgGen.customBackgroundRemoving}
        onRunBackgroundTweak={() => bgGen.runBackgroundTweak(selectedCustomBg)}
        onResetCustomPanel={() => {
          setCustomBackgroundImageDataUrl(null)
          setCustomBackgroundImagePreview(null)
          setCustomBackgroundValue('')
          bgGen.setCustomBackgroundError('')
          if (customBackgroundFileRef.current) customBackgroundFileRef.current.value = ''
          setSelectedPresetId(CUSTOM_BACKGROUND_NEW)
        }}
        onRemoveCustomImage={() => {
          setCustomBackgroundImageDataUrl(null)
          setCustomBackgroundImagePreview(null)
          bgGen.setCustomBackgroundError('')
          if (customBackgroundFileRef.current) customBackgroundFileRef.current.value = ''
        }}
      />
    )
  }

  const sideFeeLabel = oppositeSideEligible(productType) ? formatOppositeSideFee() : undefined
  const sideContents: Record<ArtworkSide, string[]> = { front: [], back: [] }
  sideContents[artworkSide].push(twoCar ? 'Large car' : 'Car')
  if (twoCar) sideContents.front.push('Small car')
  for (const side of ['front', 'back'] as const) {
    if (hasLogo(sides[side].logo)) sideContents[side].push('Logo')
    if (hasText(sides[side].texts)) sideContents[side].push('Text')
  }

  const sideNotes: string[] = []
  if (sideFeeLabel && currentSide !== artworkSide) {
    sideNotes.push(
      sideContents[currentSide].length > 0
        ? `Printing on the ${currentSide} adds ${sideFeeLabel.replace('+', '')}, however much you add.`
        : `Add anything you like here. It adds ${sideFeeLabel.replace('+', '')} in total.`
    )
  }
  const smallCarCorner = twoCar && currentSide === 'front' ? second.chestCorner : null
  const designerKeeps = forDesigner(placedItems(), artworkSide)
  const designItems: DesignItem[] = []
  const designAdditions: DesignAddition[] = []
  if (twoCar && (currentSide === 'front' || !second.carUrl)) {
    designItems.push({
      id: 'second',
      title: 'Two cars',
      summary: second.carUrl ? 'Small front, large back' : 'Add your second photo',
      alwaysOpen: !second.carUrl,
      content: (
        <SecondCarPanel
          second={second}
          firstCarUrl={firstCarUrl}
          studio={studio}
          onSwap={() => second.setFirstOnChest(!second.firstOnChest)}
          onContinueWithOne={continueWithOneCar}
          onShowFront={() => setMockupViewSide('front')}
        />
      ),
    })
  }
  if (transparentCarUrlForPreset) {
    if (currentSide === artworkSide) {
      if (!lockedPreset) {
        designItems.push({
          id: 'background',
          title: 'Background',
          summary: isCustomSavedSelection ? 'Custom' : selectedPreset?.name ?? 'None',
          content: renderBackgroundPresets(),
        })
      }
      designItems.push({
        id: 'car',
        title: 'Car',
        summary: 'Size and position',
        content: (
          <CompositeEditor
            carAdjustYPct={carAdjustYPct} setCarAdjustYPct={setCarAdjustYPct}
            carScale={carScale} setCarScale={setCarScale}
            bgScale={bgScale} setBgScale={setBgScale}
            setCompositionZoom={setCompositionZoom}
            setCarAdjustXPct={setCarAdjustXPct}
            backgroundControlsLocked={backgroundControlsLocked}
            onInViewChange={handleAdjustCompositionInView}
          />
        ),
      })
    }

    const logoAdded = hasLogo(currentLogo)
    if (logoAdded || (openItem === 'logo' && choosingLogoOn === currentSide)) {
      designItems.push({
        id: 'logo',
        title: 'Logo or badge',
        summary: !logoAdded
          ? 'Choose one'
          : (currentLogo.presetId && getCornerLogoPresetLabel(currentLogo.presetId)) || 'Your upload',
        content: (
          <LogoPanel
            key={currentSide}
            image={currentLogo}
            takenCorner={smallCarCorner}
            suggestedIds={recommendedEmblemIds}
            garmentColorTitle={selectedColorTitle}
            garmentColorHex={selectedColorHex}
            disabled={backgroundControlsLocked}
            onUpload={() => cornerImageFileRef.current?.click()}
            onPick={pickLogo}
            onUpdate={(patch) => updateLogo(currentSide, patch)}
            onRemove={() => {
              removeLogo(currentSide)
              setChoosingLogoOn(null)
              setOpenItem(null)
            }}
          />
        ),
      })
    } else {
      designAdditions.push({
        id: 'logo',
        label: 'Logo or badge',
        detail: 'Car badges, our designs or your own image',
        onAdd: () => {
          setChoosingLogoOn(currentSide)
          setOpenItem('logo')
        },
      })
    }

    if (currentTexts.length > 0) {
      designItems.push({
        id: 'text',
        title: 'Text',
        summary: currentTexts.map((layer) => layer.text.trim()).filter(Boolean).join(', ') || 'Type your text',
        content: (
          <TextLayerEditor
            textLayers={currentTexts}
            selectedTextLayerId={activeText?.id ?? null}
            setSelectedTextLayerId={textLayerHook.setSelectedTextLayerId}
            selectedTextLayer={activeText}
            availableFontOptions={availableFontOptions}
            backgroundControlsLocked={backgroundControlsLocked}
            onAddTextLayer={() => addText(currentSide)}
            onUpdateTextLayer={textLayerHook.updateTextLayer}
            onRemoveTextLayer={removeText}
            onMoveTextLayer={textLayerHook.moveTextLayer}
            onNudgeTextFontSize={textLayerHook.nudgeTextFontSize}
            getPrintZoneCornerPosition={getPrintZoneCornerPosition}
            takenCorner={smallCarCorner}
            logoCorner={logoAdded ? currentLogo.corner : null}
            onSnapToLogo={snapTextToLogo}
          />
        ),
      })
    } else {
      designAdditions.push({
        id: 'text',
        label: 'Text',
        detail: 'Name, model, plate or anything else',
        onAdd: () => addText(currentSide),
      })
    }

    if (twoCarAllowed && !twoCar && currentSide !== artworkSide) {
      designAdditions.push({
        id: 'second',
        label: `Second car, ${currentSide === 'front' ? 'small' : 'large'}`,
        detail: currentSide === 'front'
          ? 'Two cars or two angles'
          : 'Two cars or two angles. Your first car becomes small on the front',
        onAdd: startTwoCars,
      })
    }
  }

  return (
    <section className={styles.main} aria-label="Design your product">
      <StepSection
        id={PRODUCT_STEPS[1].id}
        number={2}
        title={PRODUCT_STEPS[1].label}
        state={stepState(1)}
        collapsed={carStepCollapsed}
        onToggle={vehicleLocked ? () => setCarStepExpanded((v) => !v) : undefined}
        summary={customerNotes.trim() ? `Photo added · “${customerNotes.trim()}”` : 'Photo added'}
        action={canStartFresh ? (
          <button type="button" className={styles.btnNewProject} onClick={reset}>
            Start fresh
          </button>
        ) : undefined}
      >
        <VehicleInputForm
          customerNotes={customerNotes} setCustomerNotes={setCustomerNotes}
          carImagePreview={carImagePreview} vehicleLocked={vehicleLocked}
          running={carGen.running}
          illustrationMode={illustrationMode}
          studio={studio}
          onUploadClick={() => carFileRef.current?.click()}
          onRemoveCarImage={() => {
            setCarImageDataUrl(null)
            setCarImagePreview(null)
            if (carFileRef.current) carFileRef.current.value = ''
          }}
          onLoadImageUrl={handleCarImageUrl}
        />
      </StepSection>
      <input ref={carFileRef} id={CAR_PHOTO_INPUT_ID} type="file" accept="image/*" aria-label="Upload a photo of your car" style={{ display: 'none' }} onChange={handleCarFile} />
      <input ref={illustrationFileRef} type="file" accept="image/*" aria-label="Upload your own illustration" style={{ display: 'none' }} onChange={handleIllustrationFile} />

      <div ref={showResults ? composite.resultCardRef : undefined}>
        <StepSection
          id={PRODUCT_STEPS[2].id}
          number={3}
          title={PRODUCT_STEPS[2].label}
          state={stepState(2)}
        >
          <IllustrationChoice
            illustrationMode={illustrationMode}
            vehicleLocked={vehicleLocked}
            running={carGen.running}
            canRun={canRun}
            isDone={isDone}
            revCount={carGen.revisions.length}
            studio={studio}
            hasPhoto={!!carImageDataUrl}
            onGenerate={handleChooseAi}
            onChooseDesigner={handleChooseDesigner}
            onUploadIllustration={() => illustrationFileRef.current?.click()}
            onSwitchToAi={handleSwitchToAi}
            onCancel={carGen.cancelCarGeneration}
            onReset={reset}
            customersCornerOptIn={customersCornerOptIn}
            onCustomersCornerOptInChange={setCustomersCornerOptIn}
          />
          {!isDesignerMode && <GenerationAllowance />}
          {!studio && !isDesignerMode && carGen.status.startsWith('error') && (
            <p className="mt-3 text-sm text-muted">
              Having trouble with your artwork? <ProductHelpLink topic="artwork">Need help?</ProductHelpLink>
            </p>
          )}
          {showResults && (
            <div className="mt-5">
              {carGen.revisions.length > 1 && (
                <>
                  <h2 className={styles.resultsTitle}>Result</h2>
                  <div className={styles.tweakHistoryRow}>
                    {carGen.revisions.map((rev, idx) => (
                      <button
                        key={idx}
                        type="button"
                        className={`${styles.tweakHistoryItem} ${carGen.viewIndex === idx ? styles.tweakHistoryItemActive : ''}`}
                        onClick={() => carGen.setViewIndex(idx)}
                        disabled={carGen.running}
                        title={rev.label}
                      >
                        <img src={rev.url} alt={rev.label} className={styles.tweakHistoryThumb} />
                        <span className={styles.tweakHistoryLabel}>{rev.label}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            {vehicleLocked && (
              <div className={styles.tweakPanel}>
                <div className={styles.tweakDropdownRow}>
                  <div className={styles.tweakDropdownCol}>
                    <CollapsibleTweak
                      label="Refine or fix the artwork"
                      isOpen={isVehicleTweakOpen}
                      onToggle={() => {
                        setIsVehicleTweakOpen((v) => !v)
                        setIsDesignerHandoffOpen(false)
                      }}
                    >
                      <div className={styles.setupBlock}>
                        <textarea className={styles.textarea} rows={4} placeholder="Add more detail, or fix any issues with the illustration." value={tweakNotes} onChange={(e) => setTweakNotes(e.target.value)} />
                      </div>
                      <div className={styles.tweakPanelActions}>
                        <button className={styles.btnPrimary} onClick={carGen.runGeneration} disabled={!canRun}>
                          {carGen.running ? 'Generating…' : 'Tweak'}
                        </button>
                        {carGen.running && (
                          <button type="button" className={styles.btn} onClick={carGen.cancelCarGeneration}>Cancel request</button>
                        )}
                      </div>
                    </CollapsibleTweak>
                  </div>
                  {!!viewingUrl && !carGen.running && (
                    <div className={styles.tweakDropdownCol}>
                      <CollapsibleTweak
                        label="Prefer a designer?"
                        isOpen={isDesignerHandoffOpen}
                        onToggle={() => {
                          setIsDesignerHandoffOpen((v) => !v)
                          setIsVehicleTweakOpen(false)
                        }}
                      >
                        <div className={styles.designerHandoff}>
                          <p className={styles.hint}>
                            Want a hand-drawn finish or a few refinements from a professional designer? We&apos;ll use your photo and this artwork as reference. Takes 2 to 3 days.
                          </p>
                          {(designerKeeps.dropsLogo || designerKeeps.mergesText) && (
                            <p className={styles.hint}>
                              Designer orders take one logo, with all text on one side.
                              {designerKeeps.dropsLogo && ` We'll keep the logo on the ${designerKeeps.logoSide}.`}
                              {designerKeeps.mergesText && ` All your text moves to the ${designerKeeps.textSide}.`}
                              {' '}You can change this afterwards.
                            </p>
                          )}
                          <button
                            type="button"
                            className={styles.btn}
                            onClick={handleSwitchToDesigner}
                          >
                            Send to our designer
                          </button>
                        </div>
                      </CollapsibleTweak>
                    </div>
                  )}
                </div>
                {!studio && !carGen.running && !carGen.status.startsWith('error') && (
                  <p className="mt-3 text-xs text-muted">
                    Artwork not quite right? <ProductHelpLink topic="artwork">Need help?</ProductHelpLink>
                  </p>
                )}
                <div className={styles.nextHint}>
                  <span className="font-bold text-lg">{lockedPreset ? 'Place your car on the drop background below' : 'Choose a background below'}</span>
                  <span aria-hidden className={styles.nextHintArrow}>↓</span>
                </div>
              </div>
            )}

            </div>
          )}
        </StepSection>

        <StepSection
          id={PRODUCT_STEPS[3].id}
          number={4}
          title={PRODUCT_STEPS[3].label}
          state={stepState(3)}
        >
          {isDesignerMode ? (
            <div className={styles.results}>
              {lockedPreset ? (
                <LockedBackgroundNote name={lockedPreset.name} src={lockedPreset.src} />
              ) : (
                renderBackgroundPresets()
              )}
              <input ref={customBackgroundFileRef} type="file" accept="image/*" aria-label="Upload a custom background" style={{ display: 'none' }} onChange={handleCustomBackgroundFile} disabled={backgroundControlsLocked} />

              {!isFrontOnlyProduct(productType) && (
                <ArtworkPositionSelector
                  artworkSide={artworkSide}
                  setArtworkSide={setArtworkSide}
                  disabled={false}
                />
              )}
              <TextOverlayToggle
                enabled={addTextEnabled}
                onChange={handleAddTextToggle}
                disabled={false}
              />
              {addTextEnabled && !isFrontOnlyProduct(productType) && (
                <TextPlacementSelector
                  placement={textPlacement}
                  onChange={setTextPlacement}
                  disabled={false}
                  oppositeFeeLabel={oppositeSideEligible(productType) ? formatOppositeSideFee() : undefined}
                />
              )}
              {addTextEnabled && (
                <TextLayerEditor
                  textLayers={textLayerHook.textLayers}
                  selectedTextLayerId={textLayerHook.selectedTextLayerId}
                  setSelectedTextLayerId={textLayerHook.setSelectedTextLayerId}
                  selectedTextLayer={textLayerHook.selectedTextLayer}
                  availableFontOptions={availableFontOptions}
                  backgroundControlsLocked={false}
                  onAddTextLayer={() => textLayerHook.addTextLayer()}
                  onUpdateTextLayer={textLayerHook.updateTextLayer}
                  onRemoveTextLayer={textLayerHook.removeTextLayer}
                  onMoveTextLayer={textLayerHook.moveTextLayer}
                  onNudgeTextFontSize={textLayerHook.nudgeTextFontSize}
                  getPrintZoneCornerPosition={getPrintZoneCornerPosition}
                  cornerLogo={{
                    image: printZoneCornerImage,
                    onUpdate: updatePrintZoneCornerImage,
                    onUpload: () => cornerImageFileRef.current?.click(),
                    onRemove: removePrintZoneCornerImage,
                    garmentColorTitle: selectedColorTitle,
                    onApplyPreset: applyCornerPreset,
                  }}
                  designerMode
                />
              )}
              <DesignerYesNoSection
                title="Include Source Files?"
                ariaLabel="Include source files"
                intro={`Get editable source files with your finished illustration for ${formatDesignerSourceFilesPrice()}.`}
                enabled={designerIncludeSourceFiles}
                onChange={setDesignerIncludeSourceFiles}
              />
              <DesignerYesNoSection
                title="Priority"
                ariaLabel="Priority rush order"
                intro={`Rush order: a designer finishes it in under 24 hours for ${formatDesignerPriorityPrice()}.`}
                enabled={designerPriority}
                onChange={setDesignerPriority}
              />
            </div>
          ) : hasTransparentRevision ? (
            <div className={styles.results}>
              {lockedPreset && transparentCarUrlForPreset && currentSide === artworkSide && (
                <div className="mb-6">
                  <LockedBackgroundNote name={lockedPreset.name} src={lockedPreset.src} />
                </div>
              )}
              <SideDesigner
                twoSided={twoSided}
                carSide={artworkSide}
                onCarSideChange={twoCar ? null : moveCar}
                side={currentSide}
                onSideChange={setMockupViewSide}
                contents={sideContents}
                feeLabel={sideFeeLabel}
                notes={sideNotes}
                items={designItems}
                additions={designAdditions}
                openItem={openItem}
                onOpenItem={setOpenItem}
                disabled={backgroundControlsLocked}
              />
              <input ref={customBackgroundFileRef} type="file" accept="image/*" aria-label="Upload a custom background" style={{ display: 'none' }} onChange={handleCustomBackgroundFile} disabled={backgroundControlsLocked} />
              {transparentCarUrlForPreset && !studio && (
                <DownloadArtworkSection
                  enabled={downloadArtworkEnabled}
                  onChange={setDownloadArtworkEnabled}
                  disabled={backgroundControlsLocked}
                />
              )}
            </div>
          ) : (
            <p className={styles.hint}>
              Add a background, text and a corner logo once your illustration is ready.
            </p>
          )}
        </StepSection>
      </div>

      {(!!mobileResultDockSrc || carGen.running) && (
        <button
          type="button"
          className={`${styles.mobileResultDock} ${mobileDockVisible ? styles.mobileResultDockVisible : ''}`}
          onClick={() => {
            if (mobileDockDidSwipeRef.current) {
              mobileDockDidSwipeRef.current = false
              return
            }
            if (carGen.running) {
              document.getElementById(MOCKUP_ANCHOR_ID)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
              return
            }
            setShowPreviewModal(true)
          }}
          onTouchStart={handleMobileDockTouchStart}
          onTouchEnd={handleMobileDockTouchEnd}
          aria-label={carGen.running ? 'Illustration in progress, show mockup' : 'Open mockup preview'}
          aria-hidden={!mobileDockVisible}
          tabIndex={mobileDockVisible ? 0 : -1}
        >
          {!!(mobileResultDockSrc || tshirtBaseImage) && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={(mobileResultDockSrc || tshirtBaseImage)!} alt="" />
          )}
          {carGen.running && (
            <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-void/70 backdrop-blur-sm">
              <span className="h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-ignition" aria-hidden />
              <span className="font-sub text-[10px] font-bold uppercase tracking-widest text-white">Illustrating…</span>
            </span>
          )}
        </button>
      )}

      {!!mobileResultDockSrc && !carGen.running && composite.showMobileResultDock && mobileDockDismissed && !forceDockForComposition && (
        <button
          type="button"
          className={styles.mobileResultDockEdgeHandle}
          onClick={() => setMobileDockDismissed(false)}
          onTouchStart={handleMobileDockEdgeTouchStart}
          onTouchEnd={handleMobileDockEdgeTouchEnd}
          aria-label="Show preview dock"
        >
          <span aria-hidden>❮</span>
        </button>
      )}

      <MockupPreviewModal
        open={showPreviewModal}
        onClose={() => setShowPreviewModal(false)}
      />
      <GestureGuide />
      <GenerationGate />

      <input ref={cornerImageFileRef} type="file" accept="image/*" aria-label="Upload a corner logo image" style={{ display: 'none' }} onChange={handleCornerImageFile} disabled={backgroundControlsLocked} />

      {composite.renderHiddenCanvas()}
    </section>
  )
}
