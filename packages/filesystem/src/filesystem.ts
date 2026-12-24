import {
  Blobstore,
  type BlobstoreStat,
  type BlobstoreStatKind,
  type BlobstoreStatOptions,
  DEFAULT_MAX_FILE_BYTES,
} from "@felixarntz/blobstore";
import { FileTooLargeError } from "./errors";
import type { FilesystemAdapterV1 } from "./spec";

/**
 * Kind of filesystem entry.
 */
export type FilesystemEntryKind = BlobstoreStatKind;

/**
 * Metadata for one filesystem path.
 */
export interface FilesystemStat extends BlobstoreStat {}

/**
 * Options for `stat`.
 */
export interface FilesystemStatOptions extends BlobstoreStatOptions {}

/**
 * One entry from `listDirectory`.
 */
export interface FilesystemDirectoryEntry {
  /**
   * Kind of the target. Symlinks are followed, so this is not the link itself.
   */
  kind: FilesystemEntryKind;
  /**
   * Final path segment of this entry.
   */
  name: string;
  /**
   * Path of this entry. A symlink path is followed, and `kind` describes the target.
   */
  path: string;
}

/**
 * Options for `listDirectory`.
 */
export interface FilesystemListDirectoryOptions {
  /**
   * Aborts the operation when the signal aborts. Forwarded to the adapter.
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
export interface FilesystemAddDirectoryOptions {
  /**
   * Aborts the operation when the signal aborts. Forwarded to the adapter.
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
export interface FilesystemRemoveDirectoryOptions {
  /**
   * Aborts the operation when the signal aborts. Forwarded to the adapter.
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
export interface FilesystemRenameOptions {
  /**
   * Aborts the operation when the signal aborts. Forwarded to the adapter.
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
export interface FilesystemCopyFileOptions {
  /**
   * Aborts the operation when the signal aborts. Forwarded to the adapter.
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
export interface FilesystemReadFileStreamOptions {
  /**
   * Aborts the operation when the signal aborts. Forwarded to the adapter.
   */
  abortSignal?: AbortSignal;
  /**
   * File path to read.
   */
  filePath: string;
  /**
   * Maximum number of bytes to yield for this file. A positive integer is the
   * cap. `0` means no limit. Omit it to use the store default from
   * `FilesystemOptions`.
   */
  maxFileBytes?: number;
}

/**
 * Options for `writeFileStream`.
 */
export interface FilesystemWriteFileStreamOptions {
  /**
   * Aborts the operation when the signal aborts. Forwarded to the adapter.
   */
  abortSignal?: AbortSignal;
  /**
   * File body to store.
   */
  data: ReadableStream<Uint8Array>;
  /**
   * File path to replace.
   */
  filePath: string;
}

/**
 * Options for `filesystem`.
 */
export interface FilesystemOptions {
  /**
   * Filesystem adapter. Batch and stream methods are optional.
   */
  adapter: FilesystemAdapterV1;
  /**
   * Maximum number of single-path calls in flight when the adapter omits a
   * batch method. An integer greater than or equal to 1. Omit it to use
   * `DEFAULT_MAX_CONCURRENCY`.
   */
  maxConcurrency?: number;
  /**
   * Default per-file read limit in bytes. A positive integer is the cap.
   * `0` means reads have no limit unless a call sets its own. Omit it to use
   * `DEFAULT_MAX_FILE_BYTES`.
   */
  maxFileBytes?: number;
}

/**
 * Filesystem addressed by path. Missing byte streams are filled from
 * `readFile` and `writeFile`.
 *
 * Symlinks are followed. `stat` and `listDirectory` report the target kind
 * (`"file"`, `"directory"`, or `"other"`), not the link itself. Reads and
 * writes also use the target.
 */
export class Filesystem extends Blobstore {
  /**
   * Adapter that performs filesystem I/O.
   */
  readonly #adapter: FilesystemAdapterV1;

  /**
   * Per-file read limit used when a stream call omits `maxFileBytes`.
   * `0` means no limit.
   */
  readonly #maxFileBytes: number;

  /**
   * @param options - Filesystem configuration.
   */
  constructor(options: FilesystemOptions) {
    const maxFileBytes = options.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES;
    super({
      adapter: options.adapter,
      maxConcurrency: options.maxConcurrency,
      maxFileBytes,
    });
    this.#adapter = options.adapter;
    this.#maxFileBytes = maxFileBytes;
  }

  /**
   * Working directory used to resolve relative paths.
   */
  get cwd(): string {
    return this.#adapter.cwd;
  }

  /**
   * Metadata for one path. Symlinks are followed, and `kind` is the target.
   *
   * @param options - Options for this stat.
   * @returns Size, modification time, kind, and any recorded content metadata.
   */
  override stat(options: FilesystemStatOptions): Promise<FilesystemStat> {
    return this.#adapter.stat(options);
  }

  /**
   * List one directory level. Symlinks are followed, and each entry's `kind`
   * is the target.
   *
   * Reject with `DirectoryNotFoundError` when `directoryPath` is missing.
   * Reject with `NotADirectoryError` when it is not a directory.
   *
   * @param options - Options for this list.
   * @returns Entries in the directory, excluding the directory itself.
   */
  listDirectory(
    options: FilesystemListDirectoryOptions
  ): Promise<FilesystemDirectoryEntry[]> {
    return this.#adapter.listDirectory(options);
  }

  /**
   * Create a directory and any missing parents.
   *
   * @param options - Options for this create.
   */
  addDirectory(options: FilesystemAddDirectoryOptions): Promise<void> {
    return this.#adapter.addDirectory(options);
  }

  /**
   * Delete a directory and its entries.
   *
   * Reject with `DirectoryNotFoundError` when `directoryPath` is missing.
   * Reject with `NotADirectoryError` when it is not a directory.
   *
   * @param options - Options for this delete.
   */
  removeDirectory(options: FilesystemRemoveDirectoryOptions): Promise<void> {
    return this.#adapter.removeDirectory(options);
  }

  /**
   * Move a file or directory to `newFilePath`.
   *
   * @param options - Options for this rename.
   */
  rename(options: FilesystemRenameOptions): Promise<void> {
    return this.#adapter.rename(options);
  }

  /**
   * Copy one file to `newFilePath`.
   *
   * @param options - Options for this copy.
   */
  copyFile(options: FilesystemCopyFileOptions): Promise<void> {
    return this.#adapter.copyFile(options);
  }

  /**
   * Read one file as a byte stream.
   *
   * Uses `adapter.readFileStream` when the adapter implements it. Otherwise
   * reads the whole body with `readFile` and returns a stream of that one chunk.
   *
   * @param options - Options for this read.
   * @returns A stream of the file bytes.
   */
  async readFileStream(
    options: FilesystemReadFileStreamOptions
  ): Promise<ReadableStream<Uint8Array>> {
    const maxFileBytes = resolveMaxFileBytes({
      maxFileBytes: options.maxFileBytes,
      storeMaxFileBytes: this.#maxFileBytes,
    });
    if (this.#adapter.readFileStream) {
      return this.#adapter.readFileStream({
        abortSignal: options.abortSignal,
        filePath: options.filePath,
        maxFileBytes,
      });
    }
    const data = await this.readFile({
      abortSignal: options.abortSignal,
      filePath: options.filePath,
      maxFileBytes,
    });
    return new ReadableStream({
      start(controller) {
        controller.enqueue(data);
        controller.close();
      },
    });
  }

  /**
   * Write one file from a byte stream, replacing any existing value.
   *
   * Uses `adapter.writeFileStream` when the adapter implements it. Otherwise
   * collects the stream, enforces `maxFileBytes`, and calls `writeFile`.
   *
   * @param options - Options for this write.
   */
  async writeFileStream(
    options: FilesystemWriteFileStreamOptions
  ): Promise<void> {
    if (this.#adapter.writeFileStream) {
      await this.#adapter.writeFileStream(options);
      return;
    }
    const data = await collectStream({
      abortSignal: options.abortSignal,
      data: options.data,
      filePath: options.filePath,
      maxFileBytes: this.#maxFileBytes,
    });
    await this.writeFile({
      abortSignal: options.abortSignal,
      data,
      filePath: options.filePath,
    });
  }
}

function resolveMaxFileBytes(options: {
  maxFileBytes?: number;
  storeMaxFileBytes: number;
}): number {
  const maxFileBytes = options.maxFileBytes ?? options.storeMaxFileBytes;
  if (!Number.isInteger(maxFileBytes) || maxFileBytes < 0) {
    throw new Error(
      "`maxFileBytes` must be an integer greater than or equal to 0."
    );
  }
  return maxFileBytes;
}

async function collectStream(options: {
  abortSignal?: AbortSignal;
  data: ReadableStream<Uint8Array>;
  filePath: string;
  maxFileBytes: number;
}): Promise<Uint8Array> {
  const reader = options.data.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  const onAbort = (): void => {
    reader.cancel(options.abortSignal?.reason).catch(() => undefined);
  };
  options.abortSignal?.addEventListener("abort", onAbort, { once: true });

  const readNext = async (): Promise<void> => {
    options.abortSignal?.throwIfAborted();
    const { done, value } = await reader.read();
    options.abortSignal?.throwIfAborted();
    if (done) {
      return;
    }
    total += value.byteLength;
    if (options.maxFileBytes > 0 && total > options.maxFileBytes) {
      throw new FileTooLargeError({
        filePath: options.filePath,
        maxFileBytes: options.maxFileBytes,
        size: total,
      });
    }
    chunks.push(value);
    await readNext();
  };

  try {
    await readNext();
  } catch (error) {
    try {
      await reader.cancel(error);
    } catch {
      /*
       * Best-effort cancellation so an already-errored or closed stream
       * does not mask the original failure.
       */
    }
    throw error;
  } finally {
    options.abortSignal?.removeEventListener("abort", onAbort);
    reader.releaseLock();
  }

  const data = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    data.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return data;
}
