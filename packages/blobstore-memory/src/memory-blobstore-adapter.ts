import {
  FileNotFoundError,
  FileTooLargeError,
} from "@felixarntz/blobstore/errors";
import type {
  BlobstoreAdapterV1,
  BlobstoreAdapterV1DeleteFileOptions,
  BlobstoreAdapterV1ReadFileOptions,
  BlobstoreAdapterV1StatOptions,
  BlobstoreAdapterV1WriteFileOptions,
  BlobstoreStatV1,
} from "@felixarntz/blobstore/spec";

/**
 * One object stored by `MemoryBlobstoreAdapter`.
 */
export interface MemoryBlobstoreEntry {
  /**
   * Stored bytes. This is a copy of the bytes passed to `writeFile`.
   */
  data: Uint8Array;
  /**
   * Time of the last write that stored this entry.
   */
  mtime: Date;
}

/**
 * Options for `createMemoryBlobstore`.
 */
export interface CreateMemoryBlobstoreAdapterOptions {
  /**
   * Map this adapter reads and writes. Omit it to allocate a new map.
   */
  storage?: Map<string, MemoryBlobstoreEntry>;
}

/**
 * `BlobstoreAdapterV1` backed by a `Map`.
 *
 * `storage` is the live map. Reads and writes copy byte arrays so a later
 * mutation of a caller's buffer does not change the stored bytes.
 */
export class MemoryBlobstoreAdapter implements BlobstoreAdapterV1 {
  /**
   * Live object map for this adapter. Keys are file paths.
   */
  readonly storage: Map<string, MemoryBlobstoreEntry>;

  /**
   * @param options - Adapter configuration.
   */
  constructor(options?: CreateMemoryBlobstoreAdapterOptions) {
    this.storage = options?.storage ?? new Map();
  }

  /**
   * Delete one object. A missing path resolves.
   *
   * @param options - Options for this delete.
   */
  deleteFile(options: BlobstoreAdapterV1DeleteFileOptions): Promise<void> {
    if (isAborted(options.abortSignal)) {
      return Promise.reject(options.abortSignal.reason);
    }
    this.storage.delete(options.filePath);
    return Promise.resolve();
  }

  /**
   * Read one object body.
   *
   * @param options - Options for this read.
   * @returns A copy of the stored bytes.
   */
  readFile(options: BlobstoreAdapterV1ReadFileOptions): Promise<Uint8Array> {
    if (isAborted(options.abortSignal)) {
      return Promise.reject(options.abortSignal.reason);
    }
    const entry = this.storage.get(options.filePath);
    if (!entry) {
      return Promise.reject(
        new FileNotFoundError({ filePath: options.filePath })
      );
    }
    const maxFileBytes = options.maxFileBytes ?? 0;
    if (maxFileBytes > 0 && entry.data.byteLength > maxFileBytes) {
      return Promise.reject(
        new FileTooLargeError({
          filePath: options.filePath,
          maxFileBytes,
          size: entry.data.byteLength,
        })
      );
    }
    return Promise.resolve(entry.data.slice());
  }

  /**
   * Metadata for one object.
   *
   * @param options - Options for this stat.
   * @returns Size and last write time.
   */
  stat(options: BlobstoreAdapterV1StatOptions): Promise<BlobstoreStatV1> {
    if (isAborted(options.abortSignal)) {
      return Promise.reject(options.abortSignal.reason);
    }
    const entry = this.storage.get(options.path);
    if (!entry) {
      return Promise.reject(new FileNotFoundError({ filePath: options.path }));
    }
    return Promise.resolve({
      mtime: entry.mtime,
      size: entry.data.byteLength,
    });
  }

  /**
   * Write one object body, replacing any existing value.
   *
   * @param options - Options for this write.
   */
  writeFile(options: BlobstoreAdapterV1WriteFileOptions): Promise<void> {
    if (isAborted(options.abortSignal)) {
      return Promise.reject(options.abortSignal.reason);
    }
    this.storage.set(options.filePath, {
      data: options.data.slice(),
      mtime: new Date(),
    });
    return Promise.resolve();
  }
}

function isAborted(
  abortSignal: AbortSignal | undefined
): abortSignal is AbortSignal {
  return abortSignal?.aborted === true;
}
