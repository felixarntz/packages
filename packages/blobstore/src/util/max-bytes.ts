import { FileTooLargeError } from "../errors";

/**
 * Reject a `maxFileBytes` value that is not a whole number of zero or more.
 *
 * `0` is valid and means no limit.
 *
 * @param maxFileBytes - Limit from a read or store options object.
 */
export function assertMaxFileBytes(maxFileBytes?: number): void {
  if (maxFileBytes === undefined) {
    return;
  }
  if (!Number.isInteger(maxFileBytes) || maxFileBytes < 0) {
    throw new Error(
      "`maxFileBytes` must be an integer greater than or equal to 0."
    );
  }
}

/**
 * Input for `assertBodyWithinMaxBytes`.
 */
interface AssertBodyWithinMaxBytesOptions {
  /**
   * Object body returned by the adapter.
   */
  data: Uint8Array;
  /**
   * File path the body was read from.
   */
  filePath: string;
  /**
   * Resolved per-file limit. `0` means no limit.
   */
  maxFileBytes: number;
}

/**
 * Reject a body whose byte length is greater than `maxFileBytes`.
 *
 * `0` does not reject.
 *
 * @param options - Body to check against the resolved limit.
 */
export function assertBodyWithinMaxFileBytes(
  options: AssertBodyWithinMaxBytesOptions
): void {
  const { data, maxFileBytes, filePath } = options;
  if (maxFileBytes === 0 || data.byteLength <= maxFileBytes) {
    return;
  }
  throw new FileTooLargeError({
    filePath,
    maxFileBytes,
    size: data.byteLength,
  });
}
