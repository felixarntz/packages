/**
 * Values accepted by `FileNotFoundError`.
 */
export interface FileNotFoundErrorOptions {
  /**
   * Underlying error from the store client, when there is one.
   */
  cause?: unknown;
  /**
   * File path that was missing.
   */
  filePath: string;
}

/**
 * Thrown by adapter `readFile`, `stat`, and `deleteFile` when the filePath does not
 * exist. `fileExists` treats only this error as absence.
 */
export class FileNotFoundError extends Error {
  /**
   * File path that was missing.
   */
  readonly filePath: string;

  /**
   * @param options - Error details.
   */
  constructor(options: FileNotFoundErrorOptions) {
    super(`File not found: ${options.filePath}`, { cause: options.cause });
    this.name = "FileNotFoundError";
    this.filePath = options.filePath;
  }
}
