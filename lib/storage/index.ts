import { s3Store } from "./s3";
import type { ObjectStore } from "./types";

export type { ObjectStore } from "./types";

// Provider registry. Adding a provider means one adapter and one line here.
const PROVIDERS: Record<string, () => ObjectStore> = {
  s3: () =>
    s3Store({
      endpoint: process.env.S3_ENDPOINT,
      region: process.env.S3_REGION || "us-east-1",
      bucket: process.env.S3_BUCKET || "magic-flow",
      accessKeyId: process.env.S3_ACCESS_KEY ?? "",
      secretAccessKey: process.env.S3_SECRET_KEY ?? "",
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false",
    }),
};

let store: ObjectStore | null = null;

export function storage(): ObjectStore {
  if (store) return store;
  const name = process.env.STORAGE_PROVIDER || "s3";
  const make = PROVIDERS[name];
  if (!make) throw new Error(`Unknown STORAGE_PROVIDER "${name}"`);
  if (name === "s3" && (!process.env.S3_ACCESS_KEY || !process.env.S3_SECRET_KEY))
    throw new Error("Document storage is not configured. Set the S3_* values in .env.");
  store = make();
  return store;
}

// Tests swap in an in-memory store.
export function setStorageForTests(s: ObjectStore | null) {
  store = s;
}
