import type {
  FilesystemDirectoryEntryV1,
  FilesystemStatV1,
} from "./filesystem-stat-v1";

/**
 * Options for `deleteFile`.
 */
export interface FilesystemAdapterV1DeleteFileOptions {
  /**
   * Aborts the operation when the signal aborts. The adapter forwards this
   * value to the store client.
   */
  abortSignal?: AbortSignal;
  /**
   * File path to delete.
   */
  filePath: string;
}

/**
 * Options for `readFile`.
 */
export interface FilesystemAdapterV1ReadFileOptions {
  /**
   * Aborts the operation when the signal aborts. The adapter forwards this
   * value to the store client.
   */
  abortSignal?: AbortSignal;
  /**
   * File path to read.
   */
  filePath: string;
  /**
   * Maximum number of bytes to buffer for this object. A positive integer
   * is the cap. `0` means no limit. Omit it only when calling the adapter
   * directly; the consumer passes the resolved store default instead.
   * When this is a positive integer, the adapter must not buffer or return a
   * larger body, and must reject with `FileTooLargeError`.
   */
  maxFileBytes?: number;
}

/**
 * Options for `stat`.
 */
export interface FilesystemAdapterV1StatOptions {
  /**
   * Aborts the operation when the signal aborts. The adapter forwards this
   * value to the store client.
   */
  abortSignal?: AbortSignal;
  /**
   * Path to stat. This may be a file or a directory.
   */
  path: string;
}

/**
 * Options for `writeFile`.
 */
export interface FilesystemAdapterV1WriteFileOptions {
  /**
   * Aborts the operation when the signal aborts. The adapter forwards this
   * value to the store client.
   */
  abortSignal?: AbortSignal;
  /**
   * Object body to store.
   */
  data: Uint8Array;
  /**
   * File path to replace.
   */
  filePath: string;
}

/**
 * Options for `deleteManyFiles`.
 */
export interface FilesystemAdapterV1DeleteManyFilesOptions {
  /**
   * Aborts the operation when the signal aborts. The adapter forwards this
   * value to the store client.
   */
  abortSignal?: AbortSignal;
  /**
   * File paths to delete. An empty list completes without calling the store.
   */
  filePaths: readonly string[];
}

/**
 * Options for `readManyFiles`.
 */
export interface FilesystemAdapterV1ReadManyFilesOptions {
  /**
   * Aborts the operation when the signal aborts. The adapter forwards this
   * value to the store client.
   */
  abortSignal?: AbortSignal;
  /**
   * File paths to read, in result order. An empty list resolves to an empty
   * array without calling the store.
   */
  filePaths: readonly string[];
  /**
   * Maximum number of bytes to buffer for each object, not for the sum of the
   * batch. A positive integer is the cap. `0` means no limit. Omit it only
   * when calling the adapter directly; the consumer passes the resolved store
   * default instead. When this is a positive integer, the adapter must not
   * buffer or return a larger body, and must reject with `FileTooLargeError`.
   */
  maxFileBytes?: number;
}

/**
 * Options for `writeManyFiles`.
 */
export interface FilesystemAdapterV1WriteManyFilesOptions {
  /**
   * Aborts the operation when the signal aborts. The adapter forwards this
   * value to the store client.
   */
  abortSignal?: AbortSignal;
  /**
   * Object bodies to store, keyed by file path. An empty record completes
   * without calling the store.
   */
  files: Record<string, Uint8Array>;
}

/**
 * Options for `listDirectory`.
 */
export interface FilesystemAdapterV1ListDirectoryOptions {
  /**
   * Aborts the operation when the signal aborts. The adapter forwards this
   * value to the store client.
   */
  abortSignal?: AbortSignal;
  /**
   * Directory to list. One level only.
   */
  directoryPath: string;
}

/**
 * Options for `addDirectory`.
 */
export interface FilesystemAdapterV1AddDirectoryOptions {
  /**
   * Aborts the operation when the signal aborts. The adapter forwards this
   * value to the store client.
   */
  abortSignal?: AbortSignal;
  /**
   * Directory to create, including any missing parents.
   */
  directoryPath: string;
}

/**
 * Options for `removeDirectory`.
 */
export interface FilesystemAdapterV1RemoveDirectoryOptions {
  /**
   * Aborts the operation when the signal aborts. The adapter forwards this
   * value to the store client.
   */
  abortSignal?: AbortSignal;
  /**
   * Directory to delete, including its entries.
   */
  directoryPath: string;
}

/**
 * Options for `rename`.
 */
export interface FilesystemAdapterV1RenameOptions {
  /**
   * Aborts the operation when the signal aborts. The adapter forwards this
   * value to the store client.
   */
  abortSignal?: AbortSignal;
  /**
   * Path to move the entry to. It may be in another directory.
   */
  newFilePath: string;
  /**
   * Path of the file or directory to move.
   */
  oldFilePath: string;
}

/**
 * Options for `copyFile`.
 */
export interface FilesystemAdapterV1CopyFileOptions {
  /**
   * Aborts the operation when the signal aborts. The adapter forwards this
   * value to the store client.
   */
  abortSignal?: AbortSignal;
  /**
   * Path of the copied file.
   */
  newFilePath: string;
  /**
   * Path of the file to copy.
   */
  oldFilePath: string;
}

/**
 * Options for `readFileStream`.
 */
export interface FilesystemAdapterV1ReadFileStreamOptions {
  /**
   * Aborts the operation when the signal aborts. The adapter forwards this
   * value to the store client.
   */
  abortSignal?: AbortSignal;
  /**
   * File path to read.
   */
  filePath: string;
  /**
   * Maximum number of bytes to yield for this object. A positive integer is
   * the cap. `0` means no limit. The consumer passes the resolved value.
   * When this is a positive integer, the adapter must not yield a larger body,
   * and must reject with `FileTooLargeError`.
   */
  maxFileBytes?: number;
}

/**
 * Options for `writeFileStream`.
 */
export interface FilesystemAdapterV1WriteFileStreamOptions {
  /**
   * Aborts the operation when the signal aborts. The adapter forwards this
   * value to the store client.
   */
  abortSignal?: AbortSignal;
  /**
   * Object body to store.
   */
  data: ReadableStream<Uint8Array>;
  /**
   * File path to replace.
   */
  filePath: string;
}

/**
 * Lowest common denominator for one filesystem.
 *
 * Batch methods and byte streams are optional. Implement one only when that
 * store supports the same operation natively. Do not implement it by composing
 * single-path or buffered calls, including a loop, `Promise.all`, or a
 * concurrency pool. Omit the method. The consumer fills a missing method.
 *
 * Symlinks are followed. `stat` and `listDirectory` report the target kind,
 * not the link. Reads and writes also use the target.
 */
export interface FilesystemAdapterV1 {
  /**
   * Create a directory and any missing parents.
   *
   * Resolve when `directoryPath` is already a directory. Reject with
   * `NotADirectoryError` when that path exists and is not a directory.
   */
  addDirectory: (
    options: FilesystemAdapterV1AddDirectoryOptions
  ) => Promise<void>;
  /**
   * Copy one file to `newFilePath`, replacing an existing file.
   *
   * Reject with `FileNotFoundError` when `oldFilePath` is missing. Reject with
   * `NotADirectoryError` when either path is a directory.
   */
  copyFile: (options: FilesystemAdapterV1CopyFileOptions) => Promise<void>;
  /**
   * Working directory used to resolve relative paths for this filesystem.
   */
  readonly cwd: string;
  /**
   * Delete one file. Reject with `FileNotFoundError` when `filePath` is missing.
   */
  deleteFile: (options: FilesystemAdapterV1DeleteFileOptions) => Promise<void>;
  /**
   * Delete every filePath in one batch.
   *
   * Implement only when the store supports deleting many filePaths natively. Omit it
   * otherwise. Do not compose `deleteFile` calls, including a loop,
   * `Promise.all`, or a concurrency pool.
   * Reject if any filePath is missing or any delete fails.
   */
  deleteManyFiles?: (
    options: FilesystemAdapterV1DeleteManyFilesOptions
  ) => Promise<void>;
  /**
   * List one directory level.
   *
   * Reject with `DirectoryNotFoundError` when `directoryPath` is missing. Reject
   * with `NotADirectoryError` when it is not a directory. Do not include
   * `directoryPath` itself. Follow symlinks and set `kind` from the target.
   */
  listDirectory: (
    options: FilesystemAdapterV1ListDirectoryOptions
  ) => Promise<FilesystemDirectoryEntryV1[]>;
  /**
   * Read one file body. Reject with `FileNotFoundError` when `filePath` is missing.
   * When `maxFileBytes` is a positive integer, do not buffer or return a larger
   * body. Reject with `FileTooLargeError` instead. `0` means no limit.
   */
  readFile: (
    options: FilesystemAdapterV1ReadFileOptions
  ) => Promise<Uint8Array>;
  /**
   * Read one file body as a byte stream.
   *
   * Implement only when the store supports a native byte stream. Omit it
   * otherwise. Do not implement it by buffering the body. When `maxFileBytes`
   * is a positive integer, do not yield more bytes. Reject with
   * `FileTooLargeError`. `0` means no limit.
   */
  readFileStream?: (
    options: FilesystemAdapterV1ReadFileStreamOptions
  ) => Promise<ReadableStream<Uint8Array>>;
  /**
   * Read every file body in one batch.
   *
   * Implement only when the store supports reading many file bodies natively.
   * Omit it otherwise. Do not compose `readFile` calls, including a loop,
   * `Promise.all`, or a concurrency pool.
   * Resolve to one `Uint8Array` per input filePath, same order and length.
   * Reject if any filePath is missing. When `maxFileBytes` is a positive integer, it
   * applies to each object. Do not buffer or return a larger body. Reject with
   * `FileTooLargeError`. `0` means no limit.
   */
  readManyFiles?: (
    options: FilesystemAdapterV1ReadManyFilesOptions
  ) => Promise<Uint8Array[]>;
  /**
   * Delete a directory and its entries.
   *
   * Reject with `DirectoryNotFoundError` when `directoryPath` is missing. Reject
   * with `NotADirectoryError` when it is not a directory.
   */
  removeDirectory: (
    options: FilesystemAdapterV1RemoveDirectoryOptions
  ) => Promise<void>;
  /**
   * Move a file or directory to `newFilePath`, including another directory.
   *
   * Reject with `FileNotFoundError` when `oldFilePath` is missing. Replace an
   * existing file at `newFilePath`. Reject with `DirectoryNotEmptyError` when
   * `newFilePath` is an existing non-empty directory.
   */
  rename: (options: FilesystemAdapterV1RenameOptions) => Promise<void>;
  /**
   * Metadata for one path. Follow a symlink and report the target's `kind`.
   * Reject with `FileNotFoundError` when `path` is missing. A broken symlink
   * is missing.
   */
  stat: (options: FilesystemAdapterV1StatOptions) => Promise<FilesystemStatV1>;
  /**
   * Write one file body, replacing any existing value at `filePath`.
   */
  writeFile: (options: FilesystemAdapterV1WriteFileOptions) => Promise<void>;
  /**
   * Write one file body from a byte stream.
   *
   * Implement only when the store supports a native byte stream. Omit it
   * otherwise. Do not implement it by buffering the body.
   */
  writeFileStream?: (
    options: FilesystemAdapterV1WriteFileStreamOptions
  ) => Promise<void>;
  /**
   * Write every file body in one batch.
   *
   * Implement only when the store supports writing many file bodies natively.
   * Omit it otherwise. Do not compose `writeFile` calls, including a loop,
   * `Promise.all`, or a concurrency pool.
   * Reject if any write fails.
   */
  writeManyFiles?: (
    options: FilesystemAdapterV1WriteManyFilesOptions
  ) => Promise<void>;
}
