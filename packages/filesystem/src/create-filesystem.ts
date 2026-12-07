import { type CreateFilesystemOptions, Filesystem } from "./filesystem";

/**
 * Create a `Filesystem` around `options.adapter`.
 *
 * @param options - Filesystem configuration.
 * @returns A filesystem that fills stream methods the adapter omits.
 */
export function createFilesystem(options: CreateFilesystemOptions): Filesystem {
  return new Filesystem(options);
}
