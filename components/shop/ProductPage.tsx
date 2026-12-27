"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { loadCatalog, warmOffers } from "./upsell/previewCache";
import { useCart, type CartItem } from "@/hooks/useCart";
import Image from "next/image";
import { ShoppingBag, Check, Eye, ArrowRight, Plus } from "lucide-react";
import type { Product } from "@/types/product";
import type { ProductOptions } from "@/types/productOptions";
import type { ProductDrop } from "@/types/drop";
import { useDropStatus } from "@/hooks/useDropStatus";
import DropBadge, { dropBadgeText } from "./drops/DropBadge";
import MockupPreview from "./customizer/MockupPreview";
import MockupPreviewModal from "./customizer/MockupPreviewModal";
import { useCustomizer } from "./customizer/CustomizerContext";
import { buildCutoutPng, buildTwoSidedThumbnail } from "./customizer/chestLayer";
import { buildMockupThumbnail, encodeJpeg } from "./customizer/helpers";
import {
  buildCarOnlyPrintBlob,
  buildPrintFileBlobs,
  cornersForArtworkSide,
  printSourceFor,
  type PrintFileSources,
} from "./customizer/printFiles";
import {
  getBlankMockupImage,
  isRealBackgroundUrl,
  type PrintExportMultiplierOverrides,
} from "./customizer/constants";
import { directUpload } from "@/lib/uploads/directUpload";
import { useDesignActivity } from "@/hooks/useDesignActivity";
import { useSavedDesignRestore } from "@/hooks/useSavedDesignRestore";
import EmailMyDesign from "./customizer/EmailMyDesign";
import { ShareArtwork } from "./share/ShareArtwork";
import { DOWNLOAD_ARTWORK_PRICE_CENTS } from "@/lib/shop/downloadArtwork";
import {
  DESIGNER_ILLUSTRATION_PRICE_CENTS,
  DESIGNER_PRIORITY_PRICE_CENTS,
  DESIGNER_SOURCE_FILES_PRICE_CENTS,
} from "@/lib/shop/designerAddons";
import { PRODUCT_PROMISE, productCopy } from "@/lib/shop/productContent";
import { isFrontOnlyProduct } from "@/lib/shop/wallArt";
import { VARIANT_COLOR_PARAM, VARIANT_SIZE_PARAM, variantParamKey } from "@/lib/shop/variantParams";
import { bundleUnitPrice, designRef } from "@/lib/shop/upsells";
import { useCartOffers } from "@/components/providers/OfferSettingsProvider";
import { bundleAllows } from "@/lib/offers/settings";
import {
  EDIT_PARAM,
  endDesignHandoff,
  photoSignature,
  readDesignHandoff,
  rememberDesign,
  type DesignHandoff,
} from "./customizer/designHandoff";
import {
  OPPOSITE_SIDE_PRICE_CENTS,
  designerOppositeSide,
  oppositeSideEligible,
  oppositeSideLabel,
  otherSide,
} from "@/lib/shop/oppositeSide";
import StepSection from "./product/StepSection";
import TrustBlock from "./product/TrustBlock";
import ProductHelpLink from "./product/ProductHelpLink";
import ProductRating, { type ProductRatingSummary } from "./product/ProductRating";
import StickyCartBar from "./product/StickyCartBar";
import { AnalyticsEvent } from "@/components/shared/AnalyticsEvent";
import { dollars } from "@/lib/analytics/ga";
import {
  MOCKUP_ANCHOR_ID,
  PRODUCT_STEPS,
  READY_STEP,
  productStepStatus,
  CAR_PHOTO_INPUT_ID,
  scrollToStep,
} from "./product/steps";

export interface ProductActionContext {
  product: Product;
  variantId: number | null;
  variantPrice: number | null;
  colorTitle: string | null;
  sizeTitle: string | null;
  ready: boolean;
  printSources: PrintFileSources;
  buildThumbnail: () => Promise<Blob> | null;
  selectOptionsByTitle: (titles: string[]) => { color: string | null; size: string | null };
}

const NO_GALLERY_IMAGES: string[] = [];

type CartCommitMode = "add" | "update" | "new";

function formatPrice(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

export default function ProductPage({
  product,
  options,
  galleryImages = NO_GALLERY_IMAGES,
  galleryAlts = NO_GALLERY_IMAGES,
  children,
  renderActions,
  drop = null,
  rating = null,
  reviewsHref,
}: {
  product: Product;
  rating?: ProductRatingSummary | null;
  reviewsHref?: string;
  options: ProductOptions | null;
  galleryImages?: string[];
  galleryAlts?: string[];
  drop?: ProductDrop | null;
  children?: React.ReactNode;
  renderActions?: (context: ProductActionContext) => React.ReactNode;
}) {
  const { addItem, replaceItem, openCart, items: cartItems, hydrated: cartHydrated } = useCart();
  const offers = useCartOffers();
  const bundlePercent = offers.bundle.percent;
  const {
    setTshirtBaseImage, tshirtBaseImage, artworkUrl, compositeDataUrl,
    artworkOnlyDataUrl, textOnlyDataUrl, cornersOnlyDataUrl,
    frontCornerDataUrl, frontCornerDetached,
    mockupPlacement, setProductType, setSelectedColorHex, setSelectedColorTitle, generationStatus,
    artworkSide, textPlacement, mockupViewSide, downloadArtworkEnabled, artworkHasExtras,
    oppositeSideHasContent,
    illustrationMode, customerPhotoDataUrl, customerNotes,
    designerBackgroundUrl, designerRequestedText, designerTextCorner,
    aiArtworkUrl,
    designerIncludeSourceFiles, designerPriority,
    designerCornerImageUrl, designerCornerImageLabel, designerCornerImageSide,
    setArtworkSide, setTextPlacement, setSelectedSizeTitle,
    customersCornerOptIn, carGenerating, carGenerationId,
    setDownloadArtworkEnabled, setCustomersCornerOptIn,
    twoCar, secondCarStatus, chestLayer, largeCarPhotoDataUrl,
  } = useCustomizer();
  const data = options;
  const isStudio = !!renderActions;
  const [selectedColor, setSelectedColor] = useState<number | null>(
    () => {
      const preferred = product.type === "poster" ? "white" : "black";
      const match = options?.colors.find((color) => color.title.toLowerCase() === preferred);
      return match ? match.id : options?.colors[0]?.id ?? null;
    }
  );
  const [selectedSize, setSelectedSize] = useState<number | null>(() => {
    if (!options || options.sizes.length === 0) return null;
    const preferred =
      isFrontOnlyProduct(product.type) || options.colors.length === 0
        ? options.sizes[0]
        : (options.sizes[2] ?? options.sizes[0]);
    return preferred.id;
  });
  const [added, setAdded] = useState<"added" | "updated" | null>(null);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [downloadExportError, setDownloadExportError] = useState<string | null>(null);
  const ctaRef = useRef<HTMLDivElement>(null);
  const galleryImageCount = galleryImages.length;
  const [galleryIndex, setGalleryIndex] = useState<number | null>(
    () => (!isStudio && galleryImageCount > 0 ? 0 : null)
  );

  const isFrontOnly = isFrontOnlyProduct(product.type);
  const dropStatus = useDropStatus(drop);
  const dropBlocked = !!drop && dropStatus.phase !== "live";
  const dropClosed = dropBlocked && dropStatus.phase !== null;
  const dropBlockedLabel =
    drop && dropStatus.phase && dropStatus.now !== null && dropBlocked
      ? dropBadgeText(drop, dropStatus.phase, dropStatus.now, dropStatus.left)
      : drop && dropBlocked
        ? "Limited drop"
        : null;

  useEffect(() => {
    setProductType(product.type);
  }, [product.type, setProductType]);

  useEffect(() => {
    if (!options) return;
    const params = new URLSearchParams(window.location.search);
    const color = variantParamKey(params.get(VARIANT_COLOR_PARAM));
    const size = variantParamKey(params.get(VARIANT_SIZE_PARAM));
    const colorMatch = color ? options.colors.find((option) => variantParamKey(option.title) === color) : undefined;
    const sizeMatch = size ? options.sizes.find((option) => variantParamKey(option.title) === size) : undefined;
    if (colorMatch) setSelectedColor(colorMatch.id);
    if (sizeMatch) setSelectedSize(sizeMatch.id);
  }, [options]);

  useEffect(() => {
    if (!isFrontOnly) return;
    setArtworkSide("front");
    setTextPlacement("same");
  }, [isFrontOnly, setArtworkSide, setTextPlacement]);

  const printMultiplierOverrides = useMemo((): PrintExportMultiplierOverrides | null => {
    const o: PrintExportMultiplierOverrides = {};
    if (product.printExportMultiplierFront != null)
      o.front = product.printExportMultiplierFront;
    if (product.printExportMultiplierBack != null)
      o.back = product.printExportMultiplierBack;
    return Object.keys(o).length ? o : null;
  }, [product.printExportMultiplierFront, product.printExportMultiplierBack]);

  const hasColors = (data?.colors.length ?? 0) > 0;

  const selectedVariant =
    data?.variants.find((v) => {
      if (v.sizeId !== selectedSize) return false;
      if (!hasColors) return true;
      return v.colorId === selectedColor;
    }) ?? null;

  const selectedColorObj = data?.colors.find((c) => c.id === selectedColor);

  const selectedSizeObj = data?.sizes.find((s) => s.id === selectedSize);

  const selectOptionsByTitle = useCallback(
    (titles: string[]) => {
      const wanted = titles.map((t) => t.trim().toLowerCase()).filter(Boolean);
      const color = data?.colors.find((c) => wanted.includes(c.title.trim().toLowerCase())) ?? null;
      const size = data?.sizes.find((s) => wanted.includes(s.title.trim().toLowerCase())) ?? null;
      if (color) {
        setSelectedColor(color.id);
        setGalleryIndex(null);
      }
      if (size) setSelectedSize(size.id);
      return { color: color?.title ?? null, size: size?.title ?? null };
    },
    [data]
  );
  const savedDesignPhase = useSavedDesignRestore({
    slug: product.slug,
    enabled: !isStudio,
    onOptions: selectOptionsByTitle,
  });
  const designActivity = useDesignActivity(
    savedDesignPhase === "applying" ||
      !!customerPhotoDataUrl ||
      !!customerNotes.trim() ||
      illustrationMode !== null ||
      carGenerating
  );
  const savedDesignNotice =
    savedDesignPhase === "restored"
      ? "Welcome back. Your saved design is loaded below."
      : savedDesignPhase === "expired"
        ? "That saved design link has expired. Start a new design below."
        : savedDesignPhase === "invalid"
          ? "We couldn't find that saved design. Start a new design below."
          : null;
  const [designHandoff, setDesignHandoff] = useState<DesignHandoff | null>(null);
  useEffect(() => {
    if (isStudio) return;
    const handoff = readDesignHandoff(product.slug);
    if (!handoff) return;
    setDesignHandoff(handoff);
    selectOptionsByTitle([handoff.color, handoff.size]);
  }, [isStudio, product.slug, selectOptionsByTitle]);
  const bundleHandoff = designHandoff?.mode === "bundle" ? designHandoff : null;
  const editLine =
    designHandoff?.mode === "edit" && cartHydrated
      ? (cartItems.find(
          (item) => item.lineId === designHandoff.id && item.productId === product.id && item.lineKind !== "brand"
        ) ?? null)
      : null;
  const editLineId = editLine?.lineId ?? null;
  const editRestored = useRef<string | null>(null);
  useEffect(() => {
    if (!editLine || editRestored.current === editLine.lineId) return;
    editRestored.current = editLine.lineId ?? null;
    setDownloadArtworkEnabled(!!editLine.downloadArtwork);
    setCustomersCornerOptIn(!!editLine.customersCornerOptIn);
  }, [editLine, setDownloadArtworkEnabled, setCustomersCornerOptIn]);
  const finishEdit = useCallback(() => {
    endDesignHandoff();
    setDesignHandoff(null);
    const url = new URL(window.location.href);
    url.searchParams.delete(EDIT_PARAM);
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }, []);
  const displayPrice = selectedVariant?.price ?? product.basePrice;
  const hasGeneratedImage = Boolean(artworkUrl) || twoCar;
  const secondCarReady = secondCarStatus === "off" || secondCarStatus === "ready";
  const generationRunning = generationStatus === "running";
  const isDesignerMode = illustrationMode === "designer";
  const showingGallery = galleryIndex != null && galleryImages[galleryIndex] != null;
  const canFinalizeCart = isDesignerMode
    ? !!selectedVariant && !!customerPhotoDataUrl && !uploading
    : !!selectedVariant &&
      !!artworkUrl &&
      !uploading &&
      !generationRunning &&
      secondCarReady;
  const canEmailDesign =
    !isStudio && !isDesignerMode && hasGeneratedImage && !generationRunning && !carGenerating && secondCarReady;
  const fromPrice = data?.variants.length
    ? Math.min(...data.variants.map((v) => v.price))
    : product.basePrice;
  const addonCents = isDesignerMode
    ? DESIGNER_ILLUSTRATION_PRICE_CENTS +
      (designerIncludeSourceFiles ? DESIGNER_SOURCE_FILES_PRICE_CENTS : 0) +
      (designerPriority ? DESIGNER_PRIORITY_PRICE_CENTS : 0)
    : downloadArtworkEnabled
      ? DOWNLOAD_ARTWORK_PRICE_CENTS
      : 0;
  const oppositeSide = !oppositeSideEligible(product.type)
    ? null
    : isDesignerMode
      ? designerOppositeSide({
          artworkSide,
          textPlacement,
          requestedText: designerRequestedText,
          textCorner: designerTextCorner ?? undefined,
          cornerImageUrl: designerCornerImageUrl ?? undefined,
          cornerImageSide: designerCornerImageSide ?? undefined,
        })
      : twoCar
        ? "front"
        : oppositeSideHasContent
          ? otherSide(artworkSide)
          : null;
  const oppositeSideCents = oppositeSide ? OPPOSITE_SIDE_PRICE_CENTS : 0;
  const samePhoto =
    !!designHandoff && photoSignature(customerPhotoDataUrl) === designHandoff.photoSignature;
  const bundleSourceRef = editLine
    ? editLine.lineKind === "bundle" && (!isDesignerMode || samePhoto)
      ? (editLine.bundleSourceRef ?? null)
      : null
    : bundleHandoff && !isDesignerMode
      ? bundleHandoff.ref
      : null;
  const bundleApplies =
    !!bundleSourceRef &&
    bundleAllows(offers, product.id) &&
    bundlePercent > 0 &&
    cartItems.some((item) => item.type !== product.type && designRef(item) === bundleSourceRef);
  const itemPrice = bundleApplies
    ? bundleUnitPrice(displayPrice + oppositeSideCents, offers)
    : displayPrice + oppositeSideCents;
  const ctaPrice = formatPrice(itemPrice + addonCents);
  const steps = productStepStatus({
    hasVariant: !!selectedVariant,
    hasPhoto: !!customerPhotoDataUrl,
    illustrationMode,
    hasArtwork: !!artworkUrl || twoCar,
    generationRunning,
    secondCarStatus,
  });
  const copy = productCopy(product.type);

  useEffect(() => {
    if (artworkUrl) setGalleryIndex(null);
  }, [artworkUrl]);

  useEffect(() => {
    if (!carGenerating) return;
    setGalleryIndex(null);
    if (!window.matchMedia("(max-width: 767px)").matches) return;
    const timer = window.setTimeout(() => {
      document
        .getElementById(MOCKUP_ANCHOR_ID)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [carGenerating]);

  useEffect(() => {
    const colorTitle = selectedColorObj?.title ?? (isFrontOnly ? "White" : undefined);
    const blank = getBlankMockupImage(
      product.type,
      colorTitle,
      mockupViewSide,
      selectedSizeObj?.title,
    );
    setTshirtBaseImage(blank ?? null);
  }, [
    product.type,
    selectedColorObj?.title,
    selectedSizeObj?.title,
    mockupViewSide,
    setTshirtBaseImage,
    isFrontOnly,
  ]);

  useEffect(() => {
    setSelectedColorHex(selectedColorObj?.hex ?? (isFrontOnly ? "#ffffff" : null));
  }, [selectedColorObj?.hex, setSelectedColorHex, isFrontOnly]);

  useEffect(() => {
    setSelectedColorTitle(selectedColorObj?.title ?? (isFrontOnly ? "White" : null));
  }, [selectedColorObj?.title, setSelectedColorTitle, isFrontOnly]);

  useEffect(() => {
    setSelectedSizeTitle(selectedSizeObj?.title ?? null);
  }, [selectedSizeObj?.title, setSelectedSizeTitle]);

  const uploadPng = useCallback(
    async (blob: Blob, kind: string, filename: string) => {
      const fd = new FormData();
      fd.append("file", blob, filename);
      fd.append("metadata", JSON.stringify({ kind, placement: mockupPlacement }));
      const res = await fetch("/api/save-artwork", { method: "POST", body: fd });
      if (res.ok) return (await res.json()).publicUrl as string;
      return undefined;
    },
    [mockupPlacement],
  );

  const uploadDirect = useCallback(
    async (
      kind: "print" | "text" | "thumbnail" | "download" | "corner-photo" | "corner-mockup",
      blob: Blob,
      designId?: string,
    ) => {
      try {
        const isJpeg = kind === "thumbnail" || kind === "corner-photo" || kind === "corner-mockup";
        const target = await directUpload(
          "/api/uploads",
          designId ? { kind, designId } : { kind },
          blob,
          isJpeg ? "image/jpeg" : "image/png",
        );
        return (target.ref ?? target.publicUrl) ?? undefined;
      } catch (err) {
        console.error(`Direct ${kind} upload failed:`, err);
        return undefined;
      }
    },
    [],
  );

  function currentPrintSources(): PrintFileSources {
    return {
      artworkUrl,
      compositeDataUrl,
      artworkOnlyDataUrl,
      textOnlyDataUrl,
      cornersOnlyDataUrl,
      frontCornerDataUrl,
      textPlacement,
      oppositeSideHasContent,
      artworkSide,
      mockupPlacement,
      productType: product.type,
      sizeTitle: selectedSizeObj?.title ?? null,
      printMultiplierOverrides,
      chestLayer: twoCar && !isDesignerMode ? chestLayer : null,
    };
  }

  function buildThumbnail(size?: number): Promise<Blob> | null {
    const sources = currentPrintSources();
    const thumbSource = printSourceFor(sources);
    if (sources.chestLayer) {
      const [frontBase, backBase] = (["front", "back"] as const).map((side) =>
        getBlankMockupImage(product.type, selectedColorObj?.title, side, selectedSizeObj?.title),
      );
      if (!frontBase || !backBase || !thumbSource) return null;
      return buildTwoSidedThumbnail({
        frontBase,
        chestLayer: sources.chestLayer,
        back: [
          backBase,
          thumbSource,
          mockupPlacement,
          product.type,
          "back",
          cornersOnlyDataUrl,
          selectedSizeObj?.title,
        ],
        productType: product.type,
        size,
      });
    }
    const thumbBlank = oppositeSideHasContent
      ? (getBlankMockupImage(
          product.type,
          selectedColorObj?.title,
          artworkSide,
          selectedSizeObj?.title,
        ) ?? null)
      : tshirtBaseImage;
    if (!thumbBlank || !thumbSource) return null;
    return buildMockupThumbnail(
      thumbBlank,
      thumbSource,
      mockupPlacement,
      product.type,
      artworkSide,
      cornersForArtworkSide(sources),
      selectedSizeObj?.title,
      size,
    );
  }

  async function uploadCornerAssets(): Promise<{
    cornerPhotoRef?: string;
    cornerMockupUrl?: string;
  }> {
    if (!customersCornerOptIn || isStudio) return {};
    const mockupBlob = buildThumbnail(1200);
    const [cornerPhotoRef, cornerMockupUrl] = await Promise.all([
      customerPhotoDataUrl
        ? encodeJpeg(customerPhotoDataUrl)
            .then((blob) => uploadDirect("corner-photo", blob))
            .catch(() => undefined)
        : Promise.resolve(undefined),
      mockupBlob
        ? mockupBlob.then((blob) => uploadDirect("corner-mockup", blob)).catch(() => undefined)
        : Promise.resolve(undefined),
    ]);
    return {
      ...(cornerPhotoRef ? { cornerPhotoRef } : {}),
      ...(cornerMockupUrl ? { cornerMockupUrl } : {}),
    };
  }

  function commitItem(item: Omit<CartItem, "quantity">, mode: CartCommitMode) {
    const replaced =
      mode === "update" &&
      !!editLine?.lineId &&
      replaceItem(editLine.lineId, item, {
        repointBundlesFrom: samePhoto ? designRef(editLine) : null,
      });
    if (!replaced) addItem(item, mode === "new" ? { newLine: true } : undefined);
    if (editLine) finishEdit();
    setAdded(replaced ? "updated" : "added");
    openCart();
    setTimeout(() => setAdded(null), 2000);
  }

  async function handleAddToCart(mode: CartCommitMode = "add") {
    if (!selectedVariant || !selectedSizeObj) return;
    void loadCatalog();
    const designId = crypto.randomUUID();

    if (isDesignerMode) {
      if (!customerPhotoDataUrl) return;

      setUploading(true);
      setDownloadExportError(null);
      try {
        let persistedThumbnailUrl: string | undefined;

        const persistedPhotoUrl =
          editLine?.customerPhotoUrl && samePhoto
            ? editLine.customerPhotoUrl
            : await uploadPng(
                await (await fetch(customerPhotoDataUrl)).blob(),
                "customer_photo",
                "customer-photo.jpg",
              );

        if (!persistedPhotoUrl) {
          setDownloadExportError(
            "Could not save your photo. Please try again.",
          );
          return;
        }

        if (tshirtBaseImage && artworkUrl) {
          try {
            const thumbBlob = await buildMockupThumbnail(
              tshirtBaseImage,
              artworkUrl,
              mockupPlacement,
              product.type,
              artworkSide,
              null,
              selectedSizeObj.title,
            );
            persistedThumbnailUrl = await uploadDirect("thumbnail", thumbBlob, designId);
          } catch (err) {
            console.error("Failed to build designer thumbnail:", err);
          }
        }

        let persistedBackgroundUrl: string | undefined;
        if (isRealBackgroundUrl(designerBackgroundUrl)) {
          const bgUrl = designerBackgroundUrl as string;
          const isPublicRemote =
            /^https?:\/\//i.test(bgUrl) &&
            !/localhost|127\.0\.0\.1/i.test(bgUrl);
          if (isPublicRemote) {
            persistedBackgroundUrl = bgUrl;
          } else {
            try {
              const bgRes = await fetch(bgUrl);
              const bgBlob = await bgRes.blob();
              const ext = bgBlob.type.includes("jpeg") ? "jpg" : "png";
              persistedBackgroundUrl = await uploadPng(
                bgBlob,
                "designer_background",
                `designer-background.${ext}`,
              );
            } catch (err) {
              console.error("Failed to persist designer background:", err);
            }
          }
        }

        let persistedAiArtworkUrl: string | undefined;
        if (aiArtworkUrl) {
          const isPublicRemote =
            /^https?:\/\//i.test(aiArtworkUrl) &&
            !/localhost|127\.0\.0\.1/i.test(aiArtworkUrl);
          if (isPublicRemote) {
            persistedAiArtworkUrl = aiArtworkUrl;
          } else {
            try {
              const aiRes = await fetch(aiArtworkUrl);
              const aiBlob = await aiRes.blob();
              const ext = aiBlob.type.includes("jpeg") ? "jpg" : "png";
              persistedAiArtworkUrl = await uploadPng(
                aiBlob,
                "ai_artwork_reference",
                `ai-artwork-reference.${ext}`,
              );
            } catch (err) {
              console.error("Failed to persist AI artwork reference:", err);
            }
          }
        }

        let persistedCornerImageUrl: string | undefined;
        if (designerCornerImageUrl) {
          const isPublicRemote =
            /^https?:\/\//i.test(designerCornerImageUrl) &&
            !/localhost|127\.0\.0\.1/i.test(designerCornerImageUrl);
          if (isPublicRemote) {
            persistedCornerImageUrl = designerCornerImageUrl;
          } else {
            try {
              const cornerRes = await fetch(designerCornerImageUrl);
              const cornerBlob = await cornerRes.blob();
              const ext = cornerBlob.type.includes("jpeg")
                ? "jpg"
                : cornerBlob.type.includes("svg")
                  ? "svg"
                  : "png";
              persistedCornerImageUrl = await uploadPng(
                cornerBlob,
                "designer_corner_image",
                `designer-corner-image.${ext}`,
              );
            } catch (err) {
              console.error("Failed to persist designer corner image:", err);
            }
          }
        }

        commitItem({
          productId: product.id,
          name: product.name,
          type: product.type,
          size: selectedSizeObj.title,
          color: selectedColorObj?.title ?? (isFrontOnly ? "White" : ""),
          price: displayPrice,
          artworkSide,
          illustrationMode: "designer",
          ...(bundleSourceRef ? { lineKind: "bundle" as const, bundleSourceRef } : {}),
          customerPhotoUrl: persistedPhotoUrl,
          ...(customerNotes.trim()
            ? { customerNotes: customerNotes.trim() }
            : {}),
          ...(designerRequestedText.trim()
            ? { requestedText: designerRequestedText.trim() }
            : {}),
          ...(designerTextCorner
            ? { textCorner: designerTextCorner }
            : {}),
          ...(designerRequestedText.trim() || designerTextCorner || persistedCornerImageUrl
            ? { textPlacement }
            : {}),
          ...(persistedBackgroundUrl
            ? { backgroundUrl: persistedBackgroundUrl }
            : {}),
          ...(persistedAiArtworkUrl
            ? { aiArtworkUrl: persistedAiArtworkUrl }
            : {}),
          ...(persistedCornerImageUrl
            ? {
                cornerImageUrl: persistedCornerImageUrl,
                ...(designerCornerImageLabel
                  ? { cornerImageLabel: designerCornerImageLabel }
                  : {}),
                ...(designerCornerImageSide
                  ? { cornerImageSide: designerCornerImageSide }
                  : {}),
              }
            : {}),
          ...(designerIncludeSourceFiles
            ? { includeSourceFiles: true }
            : {}),
          ...(designerPriority ? { designerPriority: true } : {}),
          ...(customersCornerOptIn ? { customersCornerOptIn: true } : {}),
          ...(persistedThumbnailUrl
            ? { thumbnailUrl: persistedThumbnailUrl }
            : {}),
        }, mode);
        rememberDesign(persistedPhotoUrl);
      } catch (err) {
        console.error("Failed to add designer item:", err);
        setDownloadExportError(
          "Could not add designer item to cart. Please try again.",
        );
      } finally {
        setUploading(false);
      }
      return;
    }

    if (!artworkUrl || generationStatus === "running" || !secondCarReady) return;

    if (frontCornerDetached && !frontCornerDataUrl) {
      setDownloadExportError("Your front badge is still loading. Please try again in a moment.");
      return;
    }

    const printSources = currentPrintSources();
    let persistedArtworkUrl: string | undefined;
    let persistedThumbnailUrl: string | undefined;
    let persistedTextArtworkUrl: string | undefined;
    let persistedDownloadFullUrl: string | undefined;
    let persistedDownloadCarOnlyUrl: string | undefined;
    let persistedDownloadSecondCarUrl: string | undefined;
    setDownloadExportError(null);

    let cornerAssets: Awaited<ReturnType<typeof uploadCornerAssets>> = {};
    const files = buildPrintFileBlobs(printSources);
    const oppositeSide = files?.textSide ?? (artworkSide === 'front' ? 'back' : 'front');

    if (files) {
      setUploading(true);
      try {
        const printBlob = files.artwork;
        const thumbBlob = buildThumbnail();
        const textBlob = files.text;

        const [printResult, thumbResult, textResult, cornerResult] = await Promise.all([
          printBlob.then((blob) => {
            const upload = uploadDirect("print", blob, designId);
            if (!bundleSourceRef) {
              void warmOffers(product.type, selectedColorObj?.title ?? "White", selectedSizeObj.title, blob, upload)
                .catch(() => {}); // Preview failures must never block the item upload.
            }
            return upload;
          }),
          thumbBlob
            ? thumbBlob.then((b) => uploadDirect("thumbnail", b, designId))
            : Promise.resolve(undefined),
          textBlob
            ? textBlob.then((b) => uploadDirect("text", b, designId))
            : Promise.resolve(undefined),
          uploadCornerAssets(),
        ]);

        cornerAssets = cornerResult;
        persistedArtworkUrl = printResult;
        persistedThumbnailUrl = thumbResult;
        persistedTextArtworkUrl = textResult;

        if (downloadArtworkEnabled) {
          if (artworkHasExtras) {
            persistedDownloadFullUrl = printResult;

            if (artworkUrl) {
              try {
                const carOnlyBlob = await buildCarOnlyPrintBlob(printSources)!;
                persistedDownloadCarOnlyUrl = await uploadDirect("download", carOnlyBlob);
              } catch (err) {
                console.error("Failed to save download car-only artwork:", err);
              }
            }
          } else {
            persistedDownloadCarOnlyUrl = printResult;
          }
          if (printSources.chestLayer) {
            persistedDownloadSecondCarUrl = await uploadDirect(
              "download",
              await buildCutoutPng(printSources.chestLayer.carUrl),
            );
          }
        }
      } catch (err) {
        console.error("Failed to build artwork:", err);
      } finally {
        setUploading(false);
      }
    }

    if (!persistedArtworkUrl || (files?.text && !persistedTextArtworkUrl)) {
      setDownloadExportError("We couldn't save the print file. Your design is still here. Please try again.");
      return;
    }

    const downloadExportsReady =
      downloadArtworkEnabled &&
      !!persistedDownloadCarOnlyUrl &&
      (!artworkHasExtras || !!persistedDownloadFullUrl) &&
      (!printSources.chestLayer || !!persistedDownloadSecondCarUrl);

    if (downloadArtworkEnabled && !downloadExportsReady) {
      setDownloadExportError(
        "Digital download could not be saved. The item was added without the download add-on. Please try again."
      );
    }

    commitItem({
      productId: product.id,
      name: product.name,
      type: product.type,
      size: selectedSizeObj.title,
      color: selectedColorObj?.title ?? (isFrontOnly ? "White" : ""),
      price: displayPrice,
      artworkSide,
      illustrationMode: "ai",
      ...(downloadExportsReady ? { downloadArtwork: true } : {}),
      ...(persistedArtworkUrl ? { artworkUrl: persistedArtworkUrl } : {}),
      ...(persistedThumbnailUrl ? { thumbnailUrl: persistedThumbnailUrl } : {}),
      ...(persistedTextArtworkUrl
        ? { textArtworkUrl: persistedTextArtworkUrl, textArtworkSide: oppositeSide }
        : {}),
      ...(downloadExportsReady && persistedDownloadFullUrl
        ? { downloadFullUrl: persistedDownloadFullUrl }
        : {}),
      ...(downloadExportsReady && persistedDownloadCarOnlyUrl
        ? { downloadCarOnlyUrl: persistedDownloadCarOnlyUrl }
        : {}),
      ...(downloadExportsReady && persistedDownloadSecondCarUrl
        ? { downloadSecondCarUrl: persistedDownloadSecondCarUrl }
        : {}),
      ...(customersCornerOptIn ? { customersCornerOptIn: true, ...cornerAssets } : {}),
      ...(carGenerationId ? { generatedCarImageId: carGenerationId } : {}),
      ...(bundleSourceRef ? { lineKind: "bundle" as const, bundleSourceRef } : {}),
    }, mode);
    if (persistedArtworkUrl) rememberDesign(persistedArtworkUrl);
  }

  const availableSizeIds = new Set(
    data?.variants
      .filter((v) => !hasColors || v.colorId === selectedColor)
      .map((v) => v.sizeId) ?? []
  );

  function handlePrimaryAction(mode: CartCommitMode = editLineId ? "update" : "add") {
    if (uploading || dropBlocked) return;
    if (steps.missingTarget) {
      scrollToStep(steps.missingTarget);
      // Must stay synchronous: iOS only opens the picker from the tap itself.
      if (steps.missingTarget === PRODUCT_STEPS[1].id) document.getElementById(CAR_PHOTO_INPUT_ID)?.click();
      return;
    }
    if (canFinalizeCart) void handleAddToCart(mode);
  }

  function openSizeGuide(e: React.MouseEvent<HTMLAnchorElement>) {
    const el = document.getElementById("size-guide");
    if (!el) return;
    e.preventDefault();
    el.setAttribute("open", "");
    el.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const ctaLabel = uploading
    ? "Saving your design…"
    : added === "updated"
      ? "Cart item updated"
      : added
        ? "Added to cart"
        : (steps.missingLabel ?? `${editLineId ? "Update cart item" : "Add to cart"} · ${ctaPrice}`);
  const ctaReady = !steps.missingLabel && canFinalizeCart;
  const optionsSummary = [selectedColorObj?.title, selectedSizeObj?.title]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="mx-auto max-w-7xl px-6 pb-6 pt-6 lg:pt-10">
      <AnalyticsEvent
        key={product.id}
        name="view_item"
        params={{
          currency: "USD",
          value: dollars(fromPrice),
          items: [
            {
              item_id: product.id,
              item_name: product.name,
              price: dollars(fromPrice),
              quantity: 1,
            },
          ],
        }}
      />
      <div className="grid gap-8 lg:grid-cols-2 lg:gap-12">
        <div className="min-w-0 lg:sticky lg:top-20 lg:self-start">
          {hasGeneratedImage && !isDesignerMode && (
            <div className="mb-3 flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setGalleryIndex(null)}
                className={`flex items-center gap-1.5 border px-4 py-2 font-sub text-xs font-bold uppercase tracking-widest transition ${
                  !showingGallery
                    ? "border-ignition bg-ignition/10 text-white"
                    : "border-border text-muted hover:border-white/30 hover:text-white"
                }`}
              >
                Live Mockup
                {!showingGallery && (
                  <span className="ml-0.5 inline-block h-1.5 w-1.5 rounded-full bg-ignition" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowPreviewModal(true)}
                className="flex items-center gap-1.5 border border-border px-4 py-2 font-sub text-xs font-bold uppercase tracking-widest text-muted transition hover:border-white/30 hover:text-white"
              >
                <Eye size={14} />
                Preview
              </button>
            </div>
          )}

          <div className="flex flex-col gap-3 lg:flex-row-reverse lg:items-start">
            <div id={MOCKUP_ANCHOR_ID} className="min-w-0 flex-1 scroll-mt-24">
              {showingGallery ? (
                <div className="relative aspect-square w-full overflow-hidden border border-border bg-obsidian">
                  <Image
                    src={galleryImages[galleryIndex]!}
                    alt={galleryAlts[galleryIndex] || `${product.name} with a custom car illustration`}
                    fill
                    className="object-cover"
                    sizes="(max-width: 1024px) 100vw, 50vw"
                    priority
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-void/90 via-void/50 to-transparent p-5 pt-16">
                    <p className="font-heading text-2xl text-white sm:text-3xl">{PRODUCT_PROMISE}</p>
                    {!isStudio && (
                      <a
                        href={`#${PRODUCT_STEPS[1].id}`}
                        onClick={(e) => {
                          e.preventDefault();
                          scrollToStep(PRODUCT_STEPS[1].id);
                        }}
                        className="mt-2 inline-flex items-center gap-1.5 font-sub text-xs font-bold uppercase tracking-widest text-ignition"
                      >
                        Start with a photo of your car <ArrowRight size={14} />
                      </a>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <MockupPreview />
                  {canEmailDesign && (
                    <ShareArtwork
                      productSlug={product.slug}
                      artwork={printSourceFor(currentPrintSources())}
                      photo={largeCarPhotoDataUrl}
                    />
                  )}
                  {canEmailDesign && (
                    <EmailMyDesign
                      productSlug={product.slug}
                      colorTitle={selectedColorObj?.title ?? (isFrontOnly ? "White" : null)}
                      sizeTitle={selectedSizeObj?.title ?? null}
                      buildMockup={() => buildThumbnail(1200)}
                    />
                  )}
                </>
              )}
            </div>

            {galleryImages.length > 0 && (
              <div className="flex gap-2 overflow-x-auto lg:max-h-[32rem] lg:w-24 lg:shrink-0 lg:flex-col lg:self-stretch lg:overflow-x-hidden lg:overflow-y-auto lg:overscroll-contain lg:[contain:size]">
                {galleryImages.map((src, i) => (
                  <button
                    key={src}
                    type="button"
                    onClick={() => setGalleryIndex(i)}
                    aria-label={galleryAlts[i] ? `Show photo ${i + 1}: ${galleryAlts[i]}` : `Show photo ${i + 1}`}
                    aria-pressed={galleryIndex === i}
                    className={`relative h-20 w-20 shrink-0 overflow-hidden border transition ${
                      galleryIndex === i
                        ? "border-ignition"
                        : "border-border hover:border-white/40"
                    }`}
                  >
                    <Image
                      src={src}
                      alt={galleryAlts[i] || `${product.name} with a custom car illustration`}
                      fill
                      className="object-cover"
                      sizes="80px"
                    />
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setGalleryIndex(null)}
                  aria-label="Show live mockup"
                  aria-pressed={!showingGallery}
                  className={`relative h-20 w-20 shrink-0 overflow-hidden border transition ${
                    !showingGallery
                      ? "border-ignition"
                      : "border-border hover:border-white/40"
                  }`}
                >
                  <Image
                    src={
                      getBlankMockupImage(
                        product.type,
                        selectedColorObj?.title,
                        "front",
                        selectedSizeObj?.title,
                      ) ?? galleryImages[0]
                    }
                    alt={`${selectedColorObj?.title ?? ""} ${product.name} design preview`.trim()}
                    fill
                    className="object-cover"
                    sizes="80px"
                  />
                  <span className="absolute inset-x-0 bottom-0 bg-void/80 py-0.5 text-center font-sub text-[9px] font-bold uppercase tracking-widest text-white">
                    Yours
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="min-w-0">
          <p className="font-sub text-xs font-bold uppercase tracking-widest text-ignition">
            {product.type}
          </p>

          <h1 className="mt-2 font-heading text-display text-white">
            {product.name}
          </h1>

          {drop && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <DropBadge
                drop={drop}
                phase={dropStatus.phase}
                now={dropStatus.now}
                left={dropStatus.left}
              />
              {drop.backgroundLabel && (
                <span className="font-body text-xs text-muted">
                  {drop.backgroundLabel} background, locked for this drop
                </span>
              )}
            </div>
          )}

          <p className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="font-heading text-4xl text-white">
              {selectedVariant
                ? formatPrice(itemPrice)
                : `From ${formatPrice(fromPrice)}`}
            </span>
            {selectedVariant && bundleApplies && (
              <span className="font-mono text-base text-muted line-through">
                {formatPrice(displayPrice + oppositeSideCents)}
              </span>
            )}
            {selectedVariant && oppositeSide && (
              <span className="font-sub text-xs font-bold uppercase tracking-widest text-ignition">
                Includes {oppositeSideLabel(oppositeSide)}
              </span>
            )}
            <span className="font-sub text-xs font-bold uppercase tracking-widest text-muted">
              {isDesignerMode
                ? `Designer illustration +${formatPrice(DESIGNER_ILLUSTRATION_PRICE_CENTS)}`
                : "Illustration included"}
            </span>
          </p>

          {rating && <ProductRating rating={rating} reviewsHref={reviewsHref} />}

          <ul className="mt-4 space-y-1.5">
            {copy.benefits.map((benefit) => (
              <li key={benefit} className="flex gap-2 font-body text-sm text-muted">
                <Check size={16} className="mt-0.5 shrink-0 text-ignition" />
                {benefit}
              </li>
            ))}
          </ul>

          <ol className="mt-6 grid grid-cols-4 gap-1" aria-label="Progress">
            {PRODUCT_STEPS.map((step, i) => {
              const done = steps.done[i];
              const current = steps.current === i;
              return (
                <li key={step.id}>
                  <a
                    href={`#${step.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      scrollToStep(step.id);
                    }}
                    aria-current={current ? "step" : undefined}
                    className="block"
                  >
                    <span
                      className={`block h-1 ${
                        done ? "bg-ignition" : current ? "bg-ignition/50" : "bg-border"
                      }`}
                    />
                    <span
                      className={`mt-1.5 block truncate font-sub text-[10px] font-bold uppercase tracking-widest ${
                        done || current ? "text-white" : "text-muted"
                      }`}
                    >
                      {i + 1}. {step.label}
                    </span>
                  </a>
                </li>
              );
            })}
          </ol>

          <div className="mt-4">
            <StepSection
              id={PRODUCT_STEPS[0].id}
              number={1}
              title={PRODUCT_STEPS[0].label}
              state={steps.done[0] ? "done" : "current"}
              summary={optionsSummary}
            >
              {!data && (
                <p className="font-body text-sm text-redline">
                  Colours and sizes couldn&apos;t load. Refresh the page to try again.
                </p>
              )}

              {data && data.colors.length > 0 && (
                <div>
                  <p className="mb-3 font-sub text-xs font-bold uppercase tracking-widest text-muted">
                    Colour: <span className="text-white">{selectedColorObj?.title ?? ""}</span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {data.colors.map((color) => (
                      <button
                        key={color.id}
                        type="button"
                        onClick={() => {
                          setSelectedColor(color.id);
                          setGalleryIndex(null);
                        }}
                        title={color.title}
                        aria-label={color.title}
                        aria-pressed={color.id === selectedColor}
                        className={`relative h-10 w-10 rounded-full border-2 transition ${
                          color.id === selectedColor
                            ? "scale-110 border-ignition"
                            : "border-border hover:border-white/40"
                        }`}
                      >
                        <span
                          className="absolute inset-1 rounded-full"
                          style={{ backgroundColor: color.hex }}
                        />
                        {color.id === selectedColor && (
                          <span className="absolute inset-0 flex items-center justify-center">
                            <Check
                              size={14}
                              className={
                                color.hex === "#000000" || color.hex === "#1a2237"
                                  ? "text-white"
                                  : "text-black"
                              }
                            />
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {data && data.sizes.length > 0 && (
                <div className={data.colors.length > 0 ? "mt-6" : ""}>
                  <div className="mb-3 flex items-center justify-between gap-4">
                    <p className="font-sub text-xs font-bold uppercase tracking-widest text-muted">
                      Size: <span className="text-white">{selectedSizeObj?.title ?? ""}</span>
                    </p>
                    {copy.sizeGuide && !isStudio && (
                      <a
                        href="#size-guide"
                        onClick={openSizeGuide}
                        className="font-sub text-xs font-bold uppercase tracking-widest text-white underline decoration-ignition underline-offset-4"
                      >
                        Size guide
                      </a>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {data.sizes.map((size) => {
                      const available = availableSizeIds.has(size.id);
                      const sizePrice = data.variants.find(
                        (v) => v.sizeId === size.id && (!hasColors || v.colorId === selectedColor)
                      )?.price;
                      return (
                        <button
                          key={size.id}
                          type="button"
                          onClick={() => available && setSelectedSize(size.id)}
                          disabled={!available}
                          aria-pressed={size.id === selectedSize}
                          className={`flex min-w-[3.5rem] flex-col items-center border px-3 py-2 font-sub text-xs font-bold uppercase tracking-widest transition ${
                            size.id === selectedSize
                              ? "border-ignition bg-ignition/10 text-white"
                              : available
                                ? "border-border text-muted hover:border-white/40 hover:text-white"
                                : "cursor-not-allowed border-border/50 text-muted/30"
                          }`}
                        >
                          {size.title}
                          {available && sizePrice != null && sizePrice !== fromPrice && (
                            <span className="mt-0.5 text-[10px] font-normal normal-case tracking-normal text-muted">
                              +{formatPrice(sizePrice - fromPrice)}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {!selectedVariant && selectedSize && (!hasColors || selectedColor) && (
                <p className="mt-3 font-body text-xs text-redline">
                  {hasColors
                    ? "This colour/size combination is not available."
                    : "This size is not available."}
                </p>
              )}
            </StepSection>
          </div>

          {dropClosed ? (
            <div
              data-testid="drop-closed"
              className="mt-6 border border-border bg-obsidian p-6 text-center"
            >
              <p className="font-heading text-2xl uppercase text-white">
                {dropStatus.phase === "upcoming"
                  ? "Coming soon"
                  : dropStatus.phase === "sold_out"
                    ? "Sold out"
                    : dropStatus.phase === "ended"
                      ? "This drop has ended"
                      : "Limited drop"}
              </p>
              <p className="mt-2 font-body text-sm text-muted">
                {dropStatus.phase === "upcoming"
                  ? "Customizing opens when the drop goes live."
                  : "Thanks for the interest. Watch the homepage for the next limited drop."}
              </p>
            </div>
          ) : savedDesignPhase === "applying" ? (
            <div className="mt-6 border border-border bg-obsidian p-6 text-center">
              <p className="font-sub text-xs font-bold uppercase tracking-widest text-white">
                Loading your saved design…
              </p>
            </div>
          ) : (
            <>
              {editLine && (
                <p role="status" className="mt-6 border border-border bg-obsidian px-4 py-3 text-sm text-muted">
                  You&apos;re editing an item in your cart. Update it to replace that item, or add this as a new item. Leave without saving and your cart stays as it was.
                </p>
              )}
              {bundleSourceRef && !editLine && (
                <p role="status" className="mt-6 border border-border bg-obsidian px-4 py-3 text-sm text-muted">
                  {bundleApplies
                    ? `Your design is loaded. Change anything you like: it stays ${bundlePercent}% off while the original is in your cart.`
                    : `Your design is loaded. The ${bundlePercent}% bundle price needs the original item in your cart.`}
                </p>
              )}
              {savedDesignNotice && (
                <p role="status" className="mt-6 border border-border bg-obsidian px-4 py-3 text-sm text-muted">
                  {savedDesignNotice}
                </p>
              )}
              <div className="contents" {...designActivity}>
                {children}
              </div>
            </>
          )}

          {renderActions ? (
            <div className="mt-6 border-t border-border pt-8">
              {renderActions({
                product,
                variantId: selectedVariant?.id ?? null,
                variantPrice: selectedVariant?.price ?? null,
                colorTitle: selectedColorObj?.title ?? (isFrontOnly ? "White" : null),
                sizeTitle: selectedSizeObj?.title ?? null,
                ready: !!selectedVariant && !!artworkUrl && !generationRunning && !isDesignerMode && secondCarReady,
                printSources: currentPrintSources(),
                buildThumbnail,
                selectOptionsByTitle,
              })}
            </div>
          ) : (
            <div ref={ctaRef} className="border-t border-border pt-6">
              <button
                type="button"
                onClick={() => handlePrimaryAction()}
                disabled={uploading || dropBlocked}
                aria-describedby={steps.missingLabel ? "cta-hint" : undefined}
                className={`flex w-full items-center justify-center gap-2 px-6 py-4 font-sub text-sm font-bold uppercase tracking-widest text-white transition-colors ${dropBlocked ? "disabled:cursor-not-allowed disabled:opacity-60" : "disabled:cursor-wait"} ${
                  ctaReady || added || uploading
                    ? "bg-ignition hover:bg-ignition/90"
                    : "border border-ignition bg-ignition/15 hover:bg-ignition/25"
                }`}
              >
                {added ? <Check size={18} /> : ctaReady || uploading ? <ShoppingBag size={18} /> : <ArrowRight size={18} />}
                {dropBlockedLabel ?? ctaLabel}
              </button>
              {editLineId && ctaReady && (
                <button
                  type="button"
                  onClick={() => handlePrimaryAction("new")}
                  disabled={uploading || dropBlocked}
                  className="mt-2 flex w-full items-center justify-center gap-2 border border-border px-6 py-3 font-sub text-xs font-bold uppercase tracking-widest text-white transition-colors hover:border-white disabled:cursor-wait disabled:opacity-60"
                >
                  <Plus size={16} />
                  Add as new item
                </button>
              )}
              {steps.missingLabel && (
                <p id="cta-hint" className="mt-2 text-center font-body text-xs text-muted">
                  Step {Math.min(steps.current, READY_STEP - 1) + 1} of {READY_STEP} · {PRODUCT_STEPS[Math.min(steps.current, READY_STEP - 1)].label}
                </p>
              )}

              {downloadExportError && (
                <p className="mt-3 font-body text-xs text-redline">
                  {downloadExportError}
                </p>
              )}

              <TrustBlock />
              <p className="mt-4 text-center font-body text-sm text-muted">
                Question before you order?{" "}
                <ProductHelpLink>Need help?</ProductHelpLink>
              </p>
            </div>
          )}
        </div>
      </div>

      {!renderActions && (
        <StickyCartBar
          targetRef={ctaRef}
          price={ctaPrice}
          stepLabel={
            steps.missingLabel
              ? `Step ${Math.min(steps.current, READY_STEP - 1) + 1} of ${READY_STEP} · ${PRODUCT_STEPS[Math.min(steps.current, READY_STEP - 1)].label}`
              : "Ready to order"
          }
          actionLabel={
            dropBlocked
              ? dropStatus.phase === "upcoming"
                ? "Coming soon"
                : dropStatus.phase === "sold_out"
                  ? "Sold out"
                  : "Ended"
              : uploading
                ? "Saving…"
                : added === "updated"
                  ? "Updated"
                  : added
                    ? "Added"
                    : steps.missingLabel
                      ? steps.missingTarget === PRODUCT_STEPS[1].id
                        ? "Upload your photo"
                        : "Continue"
                      : editLineId
                        ? "Update item"
                        : "Add to cart"
          }
          ready={ctaReady}
          busy={uploading || dropBlocked}
          onAction={() => handlePrimaryAction()}
        />
      )}

      <MockupPreviewModal
        open={showPreviewModal}
        onClose={() => setShowPreviewModal(false)}
      />
    </div>
  );
}
