import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// AES-256-GCM with the install's ENCRYPTION_MASTER_KEY (32 bytes, base64).
// Stored as "v1.<iv>.<tag>.<ciphertext>", all base64.

function masterKey() {
  const raw = process.env.ENCRYPTION_MASTER_KEY;
  const key = raw ? Buffer.from(raw, "base64") : null;
  if (!key || key.length !== 32)
    throw new Error(
      "ENCRYPTION_MASTER_KEY must be 32 bytes, base64. The installer sets it.",
    );
  return key;
}

export function encryptSecret(plain: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", masterKey(), iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [
    "v1",
    iv.toString("base64"),
    c.getAuthTag().toString("base64"),
    body.toString("base64"),
  ].join(".");
}

export function decryptSecret(stored: string) {
  const [v, iv, tag, body] = stored.split(".");
  if (v !== "v1" || !iv || !tag || !body) throw new Error("Unreadable secret.");
  const d = createDecipheriv(
    "aes-256-gcm",
    masterKey(),
    Buffer.from(iv, "base64"),
    { authTagLength: 16 },
  );
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([
    d.update(Buffer.from(body, "base64")),
    d.final(),
  ]).toString("utf8");
}

// What the UI may show about a saved key.
export const keyHint = (plain: string) =>
  plain.length > 8 ? `…${plain.slice(-4)}` : "saved";
