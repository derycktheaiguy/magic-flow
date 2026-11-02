// Vendor-only. Issues a signed license file for a client.
// Usage: npm run license:issue -- --licensee "Acme Roofing LLC" --edition standard --months 12 > acme.license.json
import { createPrivateKey, randomUUID, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { canonical, licensePayloadSchema } from "../lib/license/license";

const { values } = parseArgs({
  options: {
    licensee: { type: "string" },
    edition: { type: "string", default: "standard" },
    months: { type: "string", default: "12" },
    key: { type: "string", default: join(homedir(), ".config", "magic-flow-vendor", "license-signing-key.pem") },
  },
});
const today = new Date();
const until = new Date(today);
until.setMonth(until.getMonth() + Number(values.months));
const payload = licensePayloadSchema.parse({
  licensee: values.licensee,
  edition: values.edition,
  issued_at: today.toISOString().slice(0, 10),
  update_until: until.toISOString().slice(0, 10),
  license_id: randomUUID(),
});
const sig = sign(null, Buffer.from(canonical(payload)), createPrivateKey(readFileSync(values.key!))).toString("base64");
console.log(JSON.stringify({ v: 1, payload, sig }, null, 2));
