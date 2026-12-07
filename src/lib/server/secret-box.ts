import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/** Krypterer hemmeligheter (f.eks. husstandens API-nøkkel) med AI_KEY_SECRET, som bare finnes på serveren. */
function key() {
  const raw = process.env.AI_KEY_SECRET;
  if (!raw) throw new Error("AI_KEY_SECRET mangler på serveren");
  const buf = Buffer.from(raw, "base64");
  if (buf.length !== 32)
    throw new Error("AI_KEY_SECRET må være 32 byte (base64)");
  return buf;
}

export function seal(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [
    "v1",
    iv.toString("base64"),
    cipher.getAuthTag().toString("base64"),
    data.toString("base64"),
  ].join(".");
}

export function open(sealed: string): string {
  const [v, iv, tag, data] = sealed.split(".");
  if (v !== "v1") throw new Error("Ukjent format");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key(),
    Buffer.from(iv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(data, "base64")),
    decipher.final(),
  ]).toString("utf8");
}
