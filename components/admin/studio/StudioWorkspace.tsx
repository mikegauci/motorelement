"use client";

import ProductPage from "@/components/shop/ProductPage";
import ProductCustomizer from "@/components/shop/customizer/ProductCustomizer";
import { CustomizerProvider } from "@/components/shop/customizer/CustomizerContext";
import type { Product } from "@/types/product";
import type { ProductOptions } from "@/types/productOptions";
import StudioActions from "./StudioActions";

export default function StudioWorkspace({
  product,
  options,
}: {
  product: Product;
  options: ProductOptions | null;
}) {
  return (
    <CustomizerProvider studio>
      <ProductPage
        product={product}
        options={options}
        renderActions={(context) => <StudioActions {...context} />}
      >
        <ProductCustomizer />
      </ProductPage>
    </CustomizerProvider>
  );
}
