// The one storage interface. Features call these methods and never import a
// provider SDK. Adapters register in index.ts.
export interface ObjectStore {
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
  // A readable stream of the object, or null when it does not exist.
  get(key: string): Promise<{ body: ReadableStream<Uint8Array>; size?: number } | null>;
  remove(key: string): Promise<void>;
  // Creates the bucket on first use where the provider allows it.
  ensureReady(): Promise<void>;
}
