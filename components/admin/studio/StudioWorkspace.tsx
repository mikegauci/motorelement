"use client";

import ProductPage from "@/components/shop/ProductPage";
import ProductCustomizer from "@/components/shop/customizer/ProductCustomizer";
import { CustomizerProvider } from "@/components/shop/customizer/CustomizerContext";
import type { Product } from "@/types/product";
import StudioActions from "./StudioActions";

export default function StudioWorkspace({ product }: { product: Product }) {
  return (
    <CustomizerProvider studio>
      <ProductPage
        product={product}
        printifyProductId={product.printifyBlueprintId}
        renderActions={(context) => <StudioActions {...context} />}
      >
        <div className="mt-10 border-t border-border pt-8">
          <ProductCustomizer />
        </div>
      </ProductPage>
    </CustomizerProvider>
  );
}
