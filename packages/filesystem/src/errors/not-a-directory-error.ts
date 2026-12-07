/**
 * Values accepted by `NotADirectoryError`.
 */
// biome-ignore lint/style/useNamingConvention: the public error name is NotADirectoryError
export interface NotADirectoryErrorOptions {
  /**
   * Underlying error from the store client, when there is one.
   */
  cause?: unknown;
  /**
   * Path that was not a directory.
   */
  directoryPath: string;
}

/**
 * Thrown when a directory operation is pointed at a path that is not a directory.
 */
// biome-ignore lint/style/useNamingConvention: the public error name is NotADirectoryError
export class NotADirectoryError extends Error {
  /**
   * Path that was not a directory.
   */
  readonly directoryPath: string;

  /**
   * @param options - Error details.
   */
  constructor(options: NotADirectoryErrorOptions) {
    super(`Not a directory: ${options.directoryPath}`, {
      cause: options.cause,
    });
    this.name = "NotADirectoryError";
    this.directoryPath = options.directoryPath;
  }
}
