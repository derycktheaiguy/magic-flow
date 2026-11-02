import { createPublicKey, verify } from "node:crypto";
import { z } from "zod";
import { VENDOR_PUBLIC_KEY_PEM } from "./public-key";

// A license is a payload signed with the vendor's Ed25519 private key. The app
// only holds the public key, so it can check a license but never mint one.

export const licensePayloadSchema = z.object({
  licensee: z.string().min(1),
  edition: z.enum(["standard", "pro"]),
  issued_at: z.string().date(),
  update_until: z.string().date(),
  license_id: z.string().min(8),
});
export type LicensePayload = z.infer<typeof licensePayloadSchema>;

export const licenseFileSchema = z.object({ v: z.literal(1), payload: licensePayloadSchema, sig: z.string().min(1) });
export type LicenseFile = z.infer<typeof licenseFileSchema>;

// Stable byte form of the payload: sorted keys, no whitespace.
export const canonical = (payload: LicensePayload) =>
  JSON.stringify(Object.fromEntries(Object.entries(payload).sort(([a], [b]) => a.localeCompare(b))));

export type LicenseStatus =
  | { state: "missing" }
  | { state: "invalid"; reason: string }
  | { state: "valid"; payload: LicensePayload; updatesActive: boolean };

export function checkLicense(raw: unknown, publicKeyPem = VENDOR_PUBLIC_KEY_PEM, today = new Date()): LicenseStatus {
  if (raw == null) return { state: "missing" };
  const parsed = licenseFileSchema.safeParse(raw);
  if (!parsed.success) return { state: "invalid", reason: "Not a Magic Flow license file." };
  const { payload, sig } = parsed.data;
  const ok = verify(null, Buffer.from(canonical(payload)), createPublicKey(publicKeyPem), Buffer.from(sig, "base64"));
  if (!ok) return { state: "invalid", reason: "Signature does not match. The file was altered or not issued by the vendor." };
  // An expired update entitlement never locks the install; it only stops updates.
  const updatesActive = payload.update_until >= today.toISOString().slice(0, 10);
  return { state: "valid", payload, updatesActive };
}
