import {
  VercelBlobstoreAdapter,
  type VercelBlobstoreAdapterOptions,
} from "./vercel-blobstore-adapter";

/**
 * Create a Vercel Blob adapter.
 *
 * @param options - Adapter configuration. Omit it to use private access.
 * @returns An adapter for `blobstore`.
 */
export function createVercelBlobstore(
  options: VercelBlobstoreAdapterOptions = {}
): VercelBlobstoreAdapter {
  return new VercelBlobstoreAdapter(options);
}

/**
 * Default Vercel Blob adapter with private access.
 */
export const vercelBlobstore = createVercelBlobstore();
