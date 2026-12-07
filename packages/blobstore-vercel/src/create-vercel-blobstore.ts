import {
  type CreateVercelBlobstoreAdapterOptions,
  VercelBlobstoreAdapter,
} from "./vercel-blobstore-adapter";

export type { CreateVercelBlobstoreAdapterOptions } from "./vercel-blobstore-adapter";

/**
 * Create a Vercel Blob adapter.
 *
 * @param options - Adapter configuration. Omit it to use private access.
 * @returns An adapter for `createBlobstore`.
 */
export function createVercelBlobstore(
  options: CreateVercelBlobstoreAdapterOptions = {}
): VercelBlobstoreAdapter {
  return new VercelBlobstoreAdapter(options);
}

/**
 * Default Vercel Blob adapter with private access.
 */
export const vercelBlobstore = createVercelBlobstore();
