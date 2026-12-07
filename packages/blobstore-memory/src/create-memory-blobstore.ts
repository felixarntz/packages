import {
  MemoryBlobstoreAdapter,
  type MemoryBlobstoreAdapterOptions,
} from "./memory-blobstore-adapter";

/**
 * Create an in-memory blobstore adapter.
 *
 * @param options - Adapter configuration. There are no settings.
 * @returns An adapter for `blobstore`.
 */
export function createMemoryBlobstore(
  options?: MemoryBlobstoreAdapterOptions
): MemoryBlobstoreAdapter {
  return new MemoryBlobstoreAdapter(options);
}

/**
 * Shared in-memory blobstore adapter.
 */
export const memoryBlobstore = createMemoryBlobstore();
