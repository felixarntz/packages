import { Blobstore, type CreateBlobstoreOptions } from "./blobstore";

/**
 * Build a `Blobstore` around `options.adapter`.
 *
 * @param options - Store configuration.
 * @returns A store that fills batch methods the adapter omits.
 */
export function createBlobstore(options: CreateBlobstoreOptions): Blobstore {
  return new Blobstore(options);
}
