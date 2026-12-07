import type { BlobstoreStatV1 } from "./blobstore-stat-v1";

/**
 * Options for `deleteFile`.
 */
export interface BlobstoreAdapterV1DeleteFileOptions {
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
export interface BlobstoreAdapterV1ReadFileOptions {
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
export interface BlobstoreAdapterV1StatOptions {
  /**
   * Aborts the operation when the signal aborts. The adapter forwards this
   * value to the store client.
   */
  abortSignal?: AbortSignal;
  /**
   * Path to stat. This may be a file or, for a filesystem, a directory.
   */
  path: string;
}

/**
 * Options for `writeFile`.
 */
export interface BlobstoreAdapterV1WriteFileOptions {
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
export interface BlobstoreAdapterV1DeleteManyFilesOptions {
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
export interface BlobstoreAdapterV1ReadManyFilesOptions {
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
export interface BlobstoreAdapterV1WriteManyFilesOptions {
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
 * Lowest common denominator for one blob store.
 *
 * Batch methods are optional. Implement one only when that store supports the
 * same batch operation natively. Do not implement a batch method by composing
 * single-path calls, including a loop, `Promise.all`, or a concurrency pool.
 * Omit the method. The consumer fills a missing batch method.
 */
export interface BlobstoreAdapterV1 {
  /**
   * Delete one object. Resolve when `filePath` is already missing.
   */
  deleteFile: (options: BlobstoreAdapterV1DeleteFileOptions) => Promise<void>;
  /**
   * Delete every filePath in one batch.
   *
   * Implement only when the store supports deleting many filePaths natively. Omit it
   * otherwise. Do not compose `deleteFile` calls, including a loop,
   * `Promise.all`, or a concurrency pool.
   * A missing filePath resolves. Reject if a delete fails for another reason.
   */
  deleteManyFiles?: (
    options: BlobstoreAdapterV1DeleteManyFilesOptions
  ) => Promise<void>;
  /**
   * Read one object body. Reject with `FileNotFoundError` when `filePath` is missing.
   * When `maxFileBytes` is a positive integer, do not buffer or return a larger
   * body. Reject with `FileTooLargeError` instead. `0` means no limit.
   */
  readFile: (options: BlobstoreAdapterV1ReadFileOptions) => Promise<Uint8Array>;
  /**
   * Read every object body in one batch.
   *
   * Implement only when the store supports reading many object bodies natively.
   * Omit it otherwise. Do not compose `readFile` calls, including a loop,
   * `Promise.all`, or a concurrency pool.
   * Resolve to one `Uint8Array` per input filePath, same order and length.
   * Reject if any filePath is missing. When `maxFileBytes` is a positive integer, it
   * applies to each object. Do not buffer or return a larger body. Reject with
   * `FileTooLargeError`. `0` means no limit.
   */
  readManyFiles?: (
    options: BlobstoreAdapterV1ReadManyFilesOptions
  ) => Promise<Uint8Array[]>;
  /**
   * Metadata for one object. Reject with `FileNotFoundError` when `path` is missing.
   */
  stat: (options: BlobstoreAdapterV1StatOptions) => Promise<BlobstoreStatV1>;
  /**
   * Write one object body, replacing any existing value at `filePath`.
   */
  writeFile: (options: BlobstoreAdapterV1WriteFileOptions) => Promise<void>;
  /**
   * Write every object body in one batch.
   *
   * Implement only when the store supports writing many object bodies natively.
   * Omit it otherwise. Do not compose `writeFile` calls, including a loop,
   * `Promise.all`, or a concurrency pool.
   * Reject if any write fails.
   */
  writeManyFiles?: (
    options: BlobstoreAdapterV1WriteManyFilesOptions
  ) => Promise<void>;
}
