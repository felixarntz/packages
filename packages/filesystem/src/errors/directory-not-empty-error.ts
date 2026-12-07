/**
 * Values accepted by `DirectoryNotEmptyError`.
 */
export interface DirectoryNotEmptyErrorOptions {
  /**
   * Underlying error from the store client, when there is one.
   */
  cause?: unknown;
  /**
   * Directory that still has entries.
   */
  directoryPath: string;
}

/**
 * Thrown when `rename` targets an existing directory that still has entries.
 */
export class DirectoryNotEmptyError extends Error {
  /**
   * Directory that still has entries.
   */
  readonly directoryPath: string;

  /**
   * @param options - Error details.
   */
  constructor(options: DirectoryNotEmptyErrorOptions) {
    super(`Directory not empty: ${options.directoryPath}`, {
      cause: options.cause,
    });
    this.name = "DirectoryNotEmptyError";
    this.directoryPath = options.directoryPath;
  }
}
