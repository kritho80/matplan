/* eslint-disable @next/next/no-img-element -- bilder fra vilkårlige butikker, ikke optimalisert av Next */
import type { Product } from "@/lib/types";

export function ProductThumb({ product, size = 40 }: { product?: Pick<Product, "image_url" | "name"> | null; size?: number }) {
  const style = { width: size, height: size };
  if (product?.image_url) {
    return <img src={product.image_url} alt="" style={style} className="shrink-0 rounded-lg bg-white object-contain" loading="lazy" />;
  }
  return (
    <span style={style} className="flex shrink-0 items-center justify-center rounded-lg bg-stone-100 text-base" aria-hidden>
      {product ? "📦" : "🥕"}
    </span>
  );
}
