/* eslint-disable @next/next/no-img-element -- bilder fra vilkårlige butikker, ikke optimalisert av Next */
import type { Product } from "@/lib/types";
import { productIcon, productTint } from "@/lib/product-icons";

/** Produktbilde (butikkbilde eller foto fra Unsplash/Pexels), eller et ikon på kategorifarget bakgrunn for varer uten bilde (f.eks. generelle varer). */
export function ProductThumb({
  product,
  size = 40,
}: {
  product?: (Pick<Product, "image_url" | "name"> & Partial<Pick<Product, "category" | "image_source" | "image_credit">>) | null;
  size?: number;
}) {
  const style = { width: size, height: size };
  if (product?.image_url) {
    // Fotobilder (Unsplash/Pexels) fyller ruten; butikkbilder av pakker vises hele på hvit bakgrunn.
    const photo = !!product.image_source;
    return (
      <img
        src={product.image_url}
        alt=""
        title={photo && product.image_credit ? `Foto: ${product.image_credit}` : undefined}
        style={style}
        className={`shrink-0 rounded-lg ${photo ? "bg-stone-100 object-cover" : "bg-white object-contain"}`}
        loading="lazy"
      />
    );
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
