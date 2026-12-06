/* eslint-disable @next/next/no-img-element -- bilder fra vilkårlige butikker, ikke optimalisert av Next */
import type { Product } from "@/lib/types";
import { productIcon, productTint } from "@/lib/product-icons";

/** Produktbilde, eller et ikon på kategorifarget bakgrunn for varer uten bilde (f.eks. generelle varer). */
export function ProductThumb({
  product,
  size = 40,
}: {
  product?: (Pick<Product, "image_url" | "name"> & Partial<Pick<Product, "category">>) | null;
  size?: number;
}) {
  const style = { width: size, height: size };
  if (product?.image_url) {
    return <img src={product.image_url} alt="" style={style} className="shrink-0 rounded-lg bg-white object-contain" loading="lazy" />;
  }
  if (!product) {
    return (
      <span style={style} className="flex shrink-0 items-center justify-center rounded-lg bg-stone-100" aria-hidden>
        🥕
      </span>
    );
  }
  const p = { name: product.name, category: product.category ?? null };
  return (
    <span
      style={{ ...style, fontSize: Math.round(size * 0.55) }}
      className={`flex shrink-0 items-center justify-center rounded-lg leading-none ${productTint(p)}`}
      aria-hidden
    >
      {productIcon(p)}
    </span>
  );
}
