import { generateKeyPairSync, sign } from "node:crypto";
import { describe, expect, it } from "vitest";
import { readCustomFields } from "@/lib/extensions/custom-fields";
import { parseManifest } from "@/lib/extensions/manifest";
import { canonical, checkLicense, type LicensePayload } from "@/lib/license/license";

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const pub = publicKey.export({ type: "spki", format: "pem" }).toString();
const payload: LicensePayload = {
  licensee: "Acme Roofing LLC",
  edition: "standard",
  issued_at: "2026-11-01",
  update_until: "2027-11-01",
  license_id: "lic-00000001",
};
const signed = (p: LicensePayload) => ({ v: 1, payload: p, sig: sign(null, Buffer.from(canonical(p)), privateKey).toString("base64") });

describe("license", () => {
  it("accepts a vendor-signed license", () => {
    const s = checkLicense(signed(payload), pub, new Date("2027-01-01"));
    expect(s).toMatchObject({ state: "valid", updatesActive: true });
  });
  it("keeps working after updates expire", () => {
    expect(checkLicense(signed(payload), pub, new Date("2028-01-01"))).toMatchObject({ state: "valid", updatesActive: false });
  });
  it("rejects an edited license", () => {
    const lic = signed(payload);
    lic.payload = { ...lic.payload, update_until: "2099-01-01" };
    expect(checkLicense(lic, pub).state).toBe("invalid");
  });
  it("reports a missing license", () => {
    expect(checkLicense(null, pub).state).toBe("missing");
  });
});

describe("manifest v1", () => {
  const good = {
    id: "permit-tracker",
    name: "Permit tracker",
    version: "1.0.0",
    tier: 1,
    custom_fields: [{ entity: "organization", key: "license_no", label: "Contractor license #", type: "text" }],
  };
  it("accepts custom fields", () => {
    expect(parseManifest(JSON.stringify(good)).ok).toBe(true);
  });
  it("rejects unknown keys, bad keys, duplicates, and features not shipped yet", () => {
    const bad = (m: object) => parseManifest(JSON.stringify({ ...good, ...m }));
    expect(bad({ surprise: true }).ok).toBe(false);
    expect(bad({ custom_fields: [{ ...good.custom_fields[0], key: "Bad Key" }] }).ok).toBe(false);
    expect(bad({ custom_fields: [good.custom_fields[0], good.custom_fields[0]] }).ok).toBe(false);
    expect(bad({ automations: [{}] }).ok).toBe(false);
    expect(bad({ custom_fields: [{ entity: "job", key: "kind", label: "Kind", type: "picklist" }] }).ok).toBe(false);
  });
});

describe("custom field values", () => {
  const defs = [
    { key: "crew_size", label: "Crew size", type: "number", options: {}, required: true },
    { key: "region", label: "Region", type: "picklist", options: ["North", "South"], required: false },
    { key: "insured", label: "Insured", type: "checkbox", options: {}, required: false },
  ];
  it("coerces and validates", () => {
    const f = new FormData();
    f.set("cf__crew_size", "12");
    f.set("cf__region", "South");
    f.set("cf__insured", "on");
    expect(readCustomFields(defs, f)).toEqual({ values: { crew_size: 12, region: "South", insured: true }, errors: {} });
  });
  it("reports bad input", () => {
    const f = new FormData();
    f.set("cf__region", "East");
    expect(readCustomFields(defs, f).errors).toEqual({ crew_size: "Required.", region: "Pick from the list." });
  });
});
