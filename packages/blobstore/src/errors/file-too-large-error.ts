/**
 * Values accepted by `FileTooLargeError`.
 */
export interface FileTooLargeErrorOptions {
  /**
   * Underlying error from the store client, when there is one.
   */
  cause?: unknown;
  /**
   * File path that was too large.
   */
  filePath: string;
  /**
   * Maximum number of bytes the read allowed for this object.
   */
  maxFileBytes: number;
  /**
   * Full object size in bytes, when the store reported it before the read stopped.
   */
  size?: number;
}

/**
 * Thrown when an object body is larger than `maxFileBytes`.
 *
 * `size` is set when the full length is known. It is omitted when the read
 * stops before the full length is known.
 */
export class FileTooLargeError extends Error {
  /**
   * Maximum number of bytes the read allowed for this object.
   */
  readonly maxFileBytes: number;

  /**
   * File path that was too large.
   */
  readonly filePath: string;

  /**
   * Full object size in bytes, when known.
   */
  readonly size: number | undefined;

  /**
   * @param options - Error details.
   */
  constructor(options: FileTooLargeErrorOptions) {
    super(`File exceeds ${options.maxFileBytes} bytes: ${options.filePath}`, {
      cause: options.cause,
    });
    this.name = "FileTooLargeError";
    this.maxFileBytes = options.maxFileBytes;
    this.filePath = options.filePath;
    this.size = options.size;
  }
}
