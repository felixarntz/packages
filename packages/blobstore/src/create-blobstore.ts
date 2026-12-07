import { Blobstore, type BlobstoreOptions } from "./blobstore";

/**
 * Create a `Blobstore` around `options.adapter`.
 *
 * @param options - Store configuration.
 * @returns A store that fills batch methods the adapter omits.
 */
export function blobstore(options: BlobstoreOptions): Blobstore {
  return new Blobstore(options);
}
