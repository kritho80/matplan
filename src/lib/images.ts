import { getSupabase } from "@/lib/supabase/client";

export const DISH_IMAGE_BUCKET = "dish-images";

/** Skalerer ned og komprimerer et bilde fra kamera/galleri til JPEG (maks 1200 px), så opplastingen blir rask. */
export async function compressImage(file: Blob, maxSize = 1200, quality = 0.82): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Kunne ikke lage bildet"))), "image/jpeg", quality),
  );
}

/** Laster opp et bilde for familien og returnerer den offentlige adressen. */
export async function uploadDishImage(familyId: string, file: Blob): Promise<{ url: string } | { error: string }> {
  let blob: Blob;
  try {
    blob = await compressImage(file);
  } catch {
    return { error: "Klarte ikke å lese bildet. Prøv et annet." };
  }
  const supabase = getSupabase();
  const path = `${familyId}/${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage.from(DISH_IMAGE_BUCKET).upload(path, blob, { contentType: "image/jpeg", cacheControl: "31536000" });
  if (error) return { error: error.message };
  return { url: supabase.storage.from(DISH_IMAGE_BUCKET).getPublicUrl(path).data.publicUrl };
}

/** Henter bilde fra en lenke (bildeadresse eller oppskriftsside) via serveren og lagrer det i bucketen. */
export async function importDishImage(familyId: string, url: string): Promise<{ url: string } | { error: string }> {
  try {
    const res = await fetch("/api/images/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, familyId }),
    });
    const json = (await res.json()) as { url?: string; error?: string };
    if (!res.ok || !json.url) return { error: json.error ?? "Fant ikke noe bilde på lenken." };
    return { url: json.url };
  } catch {
    return { error: "Fant ikke noe bilde på lenken." };
  }
}
