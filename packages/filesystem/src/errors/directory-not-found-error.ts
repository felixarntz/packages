/**
 * Values accepted by `DirectoryNotFoundError`.
 */
export interface DirectoryNotFoundErrorOptions {
  /**
   * Underlying error from the store client, when there is one.
   */
  cause?: unknown;
  /**
   * Directory path that was missing.
   */
  directoryPath: string;
}

/**
 * Thrown when a directory operation is pointed at a path that does not exist.
 */
export class DirectoryNotFoundError extends Error {
  /**
   * Directory path that was missing.
   */
  readonly directoryPath: string;

  /**
   * @param options - Error details.
   */
  constructor(options: DirectoryNotFoundErrorOptions) {
    super(`Directory not found: ${options.directoryPath}`, {
      cause: options.cause,
    });
    this.name = "DirectoryNotFoundError";
    this.directoryPath = options.directoryPath;
  }
}
