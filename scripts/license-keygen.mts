// Vendor-only. Creates the Ed25519 key pair that signs licenses.
// The private key stays on the vendor's machine; back it up. Paste the printed
// public key into lib/license/public-key.ts.
import { generateKeyPairSync } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const dir = join(homedir(), ".config", "magic-flow-vendor");
const file = join(dir, "license-signing-key.pem");
if (existsSync(file)) {
  console.error(`Refusing to overwrite ${file}. Move it first if you really mean to rotate keys.`);
  process.exit(1);
}
const { publicKey, privateKey } = generateKeyPairSync("ed25519");
mkdirSync(dir, { recursive: true, mode: 0o700 });
writeFileSync(file, privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
console.log(`Private key written to ${file}\n`);
console.log(publicKey.export({ type: "spki", format: "pem" }));
