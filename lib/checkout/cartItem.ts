import type { CartItem } from "@/hooks/useCart";

function artworkBySide(item: CartItem) {
  const artwork: { front?: string; back?: string } = {};
  if (item.artworkUrl) artwork[item.artworkSide ?? "front"] = item.artworkUrl;
  if (item.textArtworkUrl && item.textArtworkSide) {
    artwork[item.textArtworkSide] ??= item.textArtworkUrl;
  }
  return artwork;
}

export function toCheckoutItem(item: CartItem) {
  if (item.listing) {
    return {
      listing: item.listing.slug,
      productId: item.productId,
      size: item.size,
      color: item.color,
      quantity: item.quantity,
    };
  }
  const isDesigner = item.illustrationMode === "designer";
  return {
    productId: item.productId,
    ...(item.lineKind ? { kind: item.lineKind } : {}),
    teeDesign: item.teeDesign,
    teePosition: item.teePosition,
    ...(item.bundleSourceRef ? { bundleSourceRef: item.bundleSourceRef } : {}),
    size: item.size,
    color: item.color,
    quantity: item.quantity,
    illustrationMode: isDesigner ? "designer" : "ai",
    thumbnailUrl: item.thumbnailUrl,
    customersCornerOptIn: !!item.customersCornerOptIn,
    generatedCarImageId: item.generatedCarImageId,
    ...(item.cornerListing && !item.lineKind ? { cornerListing: item.cornerListing } : {}),
    ...(item.customersCornerOptIn
      ? { corner: { photoRef: item.cornerPhotoRef, mockupUrl: item.cornerMockupUrl } }
      : {}),
    addons: {
      downloadArtwork: !!item.downloadArtwork,
      includeSourceFiles: !!item.includeSourceFiles,
      designerPriority: !!item.designerPriority,
    },
    ...(isDesigner
      ? {
          designer: {
            artworkSide: item.artworkSide,
            customerPhotoUrl: item.customerPhotoUrl,
            customerNotes: item.customerNotes,
            aiArtworkUrl: item.aiArtworkUrl,
            backgroundUrl: item.backgroundUrl,
            requestedText: item.requestedText,
            textPlacement: item.textPlacement,
            textCorner: item.textCorner,
            cornerImageUrl: item.cornerImageUrl,
            cornerImageLabel: item.cornerImageLabel,
            cornerImageSide: item.cornerImageSide,
            designerLayout: item.designerLayout,
          },
        }
      : {
          artworkSide: item.artworkSide,
          artwork: artworkBySide(item),
          downloads: item.downloadArtwork
            ? {
                full: item.downloadFullUrl,
                carOnly: item.downloadCarOnlyUrl,
                secondCar: item.downloadSecondCarUrl,
              }
            : undefined,
        }),
  };
}
