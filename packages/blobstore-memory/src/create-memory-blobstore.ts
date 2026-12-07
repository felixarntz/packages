import {
  type CreateMemoryBlobstoreAdapterOptions,
  MemoryBlobstoreAdapter,
} from "./memory-blobstore-adapter";

export type { CreateMemoryBlobstoreAdapterOptions } from "./memory-blobstore-adapter";

/**
 * Create an in-memory blobstore adapter.
 *
 * @param options - Adapter configuration. There are no settings.
 * @returns An adapter for `createBlobstore`.
 */
export function createMemoryBlobstore(
  options?: CreateMemoryBlobstoreAdapterOptions
): MemoryBlobstoreAdapter {
  return new MemoryBlobstoreAdapter(options);
}

/**
 * Shared in-memory blobstore adapter.
 */
export const memoryBlobstore = createMemoryBlobstore();
