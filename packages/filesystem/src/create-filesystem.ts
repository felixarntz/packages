import { Filesystem, type FilesystemOptions } from "./filesystem";

/**
 * Create a `Filesystem` around `options.adapter`.
 *
 * @param options - Filesystem configuration.
 * @returns A filesystem that fills stream methods the adapter omits.
 */
export function filesystem(options: FilesystemOptions): Filesystem {
  return new Filesystem(options);
}
