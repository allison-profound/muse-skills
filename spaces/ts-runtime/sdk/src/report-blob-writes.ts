import type { BlobClient } from "./server-contract";

/** `blobs`, calling `onWrite` whenever a file is stored or deleted. */
export function reportBlobWrites(blobs: BlobClient, onWrite: () => void): BlobClient {
  return {
    ...blobs,
    put(key, data, options) {
      onWrite();
      return blobs.put(key, data, options);
    },
    delete(key) {
      onWrite();
      return blobs.delete(key);
    },
  };
}
