import { FileNotFoundError } from "./errors";
import type { BatchResult, OkOrError } from "./ok-or-error";
import type { BlobstoreAdapterV1 } from "./spec";
import { mapWithConcurrency } from "./util/map-with-concurrency";
import {
  assertBodyWithinMaxFileBytes,
  assertMaxFileBytes,
} from "./util/max-bytes";
import { createRecord } from "./util/record";
import { decodeUtf8, encodeUtf8 } from "./util/utf8";

/**
 * Default cap on single-path calls in flight when an adapter omits a batch method.
 */
export const DEFAULT_MAX_CONCURRENCY = 8;

/**
 * Default per-file read limit, 256 MiB.
 *
 * A read returns the whole body as one `Uint8Array`. 256 MiB covers typical
 * documents, images, and archives, and stays within a fraction of the default
 * Node.js heap and a 1 GiB process. `0` means no limit.
 */
export const DEFAULT_MAX_FILE_BYTES = 256 * 1024 * 1024;

/**
 * Options for `createBlobstore` and the `Blobstore` constructor.
 */
export interface CreateBlobstoreOptions {
  /**
   * Adapter this store delegates single-path I/O to.
   */
  adapter: BlobstoreAdapterV1;
  /**
   * Maximum number of single-path calls in flight when the adapter omits a
   * batch method. An integer greater than or equal to 1. Omit it to use
   * `DEFAULT_MAX_CONCURRENCY`.
   */
  maxConcurrency?: number;
  /**
   * Default per-file read limit in bytes. A positive integer is the cap.
   * `0` means reads have no limit unless a call sets its own. Omit it to use
   * `DEFAULT_MAX_FILE_BYTES` (256 MiB).
   */
  maxFileBytes?: number;
}

/**
 * Kind of object reported by `stat`.
 *
 * A blob store always reports `"file"`, however "stat" is not a file-only concept,
 * and actual filesystems can report `"file"`, `"directory"`, or `"other"`.
 */
export type BlobstoreStatKind = "file" | "directory" | "other";

/**
 * Byte length and the metadata a blob object can provide.
 *
 * Filesystem identity (`dev`, `ino`, `mode`, `uid`, `gid`, directory checks)
 * is omitted. A blob is addressed by filePath.
 */
export interface BlobstoreStat {
  /**
   * Cache-control directive when the store records one.
   */
  cacheControl?: string;
  /**
   * Content-disposition directive when the store records one.
   */
  contentDisposition?: string;
  /**
   * MIME type when the store records one.
   */
  contentType?: string;
  /**
   * Entity tag when the store records one.
   */
  etag?: string;
  /**
   * Kind of object. Blob stores report `"file"`.
   */
  kind: BlobstoreStatKind;
  /**
   * Last modification time of the object.
   */
  mtime: Date;
  /**
   * Object size in bytes.
   */
  size: number;
}

/**
 * Options for `deleteFile`.
 */
export interface BlobstoreDeleteFileOptions {
  /**
   * Aborts the operation when the signal aborts. Forwarded to the adapter.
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
export interface BlobstoreReadFileOptions {
  /**
   * Aborts the operation when the signal aborts. Forwarded to the adapter.
   */
  abortSignal?: AbortSignal;
  /**
   * File path to read.
   */
  filePath: string;
  /**
   * Maximum number of bytes to buffer for this object. A positive integer
   * is the cap. `0` means no limit. Omit it to use the store default from
   * `CreateBlobstoreOptions`.
   */
  maxFileBytes?: number;
}

/**
 * Options for `stat`.
 */
export interface BlobstoreStatOptions {
  /**
   * Aborts the operation when the signal aborts. Forwarded to the adapter.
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
export interface BlobstoreWriteFileOptions {
  /**
   * Aborts the operation when the signal aborts. Forwarded to the adapter.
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
 * Options for `fileExists`.
 */
export interface BlobstoreFileExistsOptions {
  /**
   * Aborts the operation when the signal aborts. Forwarded to the adapter.
   */
  abortSignal?: AbortSignal;
  /**
   * File path to check.
   */
  filePath: string;
}

/**
 * Options for `readTextFile`.
 */
export interface BlobstoreReadTextFileOptions {
  /**
   * Aborts the operation when the signal aborts. Forwarded to the adapter.
   */
  abortSignal?: AbortSignal;
  /**
   * File path to read.
   */
  filePath: string;
  /**
   * Maximum number of bytes to buffer for this object, counted before UTF-8
   * decoding. A positive integer is the cap. `0` means no limit. Omit it to
   * use the store default from `CreateBlobstoreOptions`.
   */
  maxFileBytes?: number;
}

/**
 * Options for `readManyFiles`.
 */
export interface BlobstoreReadManyFilesOptions {
  /**
   * Aborts the operation when the signal aborts. Forwarded to the adapter.
   */
  abortSignal?: AbortSignal;
  /**
   * File paths to read. An empty list resolves to an empty record without
   * calling the store.
   */
  filePaths: readonly string[];
  /**
   * Maximum number of bytes to buffer for each object, not for the sum of the
   * batch. A positive integer is the cap. `0` means no limit. Omit it to use
   * the store default from `CreateBlobstoreOptions`.
   */
  maxFileBytes?: number;
  /**
   * When `true`, the first failed read rejects the call.
   * When `false` or omitted, the call resolves and each file path maps to an
   * `OkOrError`.
   */
  stopOnError?: boolean;
}

/**
 * Options for `readManyTextFiles`.
 */
export interface BlobstoreReadManyTextFilesOptions {
  /**
   * Aborts the operation when the signal aborts. Forwarded to the adapter.
   */
  abortSignal?: AbortSignal;
  /**
   * File paths to read. An empty list resolves to an empty record without
   * calling the store.
   */
  filePaths: readonly string[];
  /**
   * Maximum number of bytes to buffer for each object, counted before UTF-8
   * decoding. This is not a limit on the sum of the batch. A positive integer
   * is the cap. `0` means no limit. Omit it to use the store default from
   * `CreateBlobstoreOptions`.
   */
  maxFileBytes?: number;
  /**
   * When `true`, the first failed read rejects the call.
   * When `false` or omitted, the call resolves and each file path maps to an
   * `OkOrError`.
   */
  stopOnError?: boolean;
}

/**
 * Options for `writeTextFile`.
 */
export interface BlobstoreWriteTextFileOptions {
  /**
   * Aborts the operation when the signal aborts. Forwarded to the adapter.
   */
  abortSignal?: AbortSignal;
  /**
   * String to encode as UTF-8 and store at `filePath`.
   */
  content: string;
  /**
   * File path to replace.
   */
  filePath: string;
}

/**
 * Options for `writeManyFiles`.
 */
export interface BlobstoreWriteManyFilesOptions {
  /**
   * Aborts the operation when the signal aborts. Forwarded to the adapter.
   */
  abortSignal?: AbortSignal;
  /**
   * Object bodies to store, keyed by file path. An empty record resolves
   * without calling the store.
   */
  files: Record<string, Uint8Array>;
  /**
   * When `true`, the first failed write rejects the call.
   * When `false` or omitted, the call resolves and each file path maps to an
   * `OkOrError<undefined>`.
   */
  stopOnError?: boolean;
}

/**
 * Options for `deleteManyFiles`.
 */
export interface BlobstoreDeleteManyFilesOptions {
  /**
   * Aborts the operation when the signal aborts. Forwarded to the adapter.
   */
  abortSignal?: AbortSignal;
  /**
   * File paths to delete. An empty list resolves without calling the store.
   */
  filePaths: readonly string[];
  /**
   * When `true`, the first failed delete rejects the call.
   * When `false` or omitted, the call resolves and each file path maps to an
   * `OkOrError<undefined>`.
   */
  stopOnError?: boolean;
}

/**
 * Options for `writeManyTextFiles`.
 */
export interface BlobstoreWriteManyTextFilesOptions {
  /**
   * Aborts the operation when the signal aborts. Forwarded to the adapter.
   */
  abortSignal?: AbortSignal;
  /**
   * Strings to encode as UTF-8 and store, keyed by file path. An empty record
   * resolves without calling the store.
   */
  files: Record<string, string>;
  /**
   * When `true`, the first failed write rejects the call.
   * When `false` or omitted, the call resolves and each file path maps to an
   * `OkOrError<undefined>`.
   */
  stopOnError?: boolean;
}

/**
 * Blob store addressed by filePath. Batch methods use the adapter batch when
 * present and otherwise fan out with `maxConcurrency`.
 */
export class Blobstore {
  /**
   * Adapter that performs store I/O.
   */
  readonly #adapter: BlobstoreAdapterV1;

  /**
   * Maximum number of single-path calls in flight for a missing batch method.
   */
  readonly #maxConcurrency: number;

  /**
   * Per-file read limit used when a read omits `maxFileBytes`. `0` means no limit.
   */
  readonly #maxFileBytes: number;

  /**
   * @param options - Store configuration.
   */
  constructor(options: CreateBlobstoreOptions) {
    const maxConcurrency = options.maxConcurrency ?? DEFAULT_MAX_CONCURRENCY;
    if (!Number.isInteger(maxConcurrency) || maxConcurrency < 1) {
      throw new Error(
        "`maxConcurrency` must be an integer greater than or equal to 1."
      );
    }
    const maxFileBytes = options.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES;
    assertMaxFileBytes(maxFileBytes);
    this.#adapter = options.adapter;
    this.#maxConcurrency = maxConcurrency;
    this.#maxFileBytes = maxFileBytes;
  }

  /**
   * Read one object body.
   *
   * @param options - Options for this read.
   * @returns The object body.
   */
  async readFile(options: BlobstoreReadFileOptions): Promise<Uint8Array> {
    const maxFileBytes = options.maxFileBytes ?? this.#maxFileBytes;
    assertMaxFileBytes(maxFileBytes);
    const data = await this.#adapter.readFile({ ...options, maxFileBytes });
    assertBodyWithinMaxFileBytes({
      data,
      filePath: options.filePath,
      maxFileBytes,
    });
    return data;
  }

  /**
   * Write one object body, replacing any existing value at `filePath`.
   *
   * @param options - Options for this write.
   */
  writeFile(options: BlobstoreWriteFileOptions): Promise<void> {
    return this.#adapter.writeFile(options);
  }

  /**
   * Read one object and decode it as UTF-8.
   *
   * @param options - Options for this read.
   * @returns The decoded string.
   */
  async readTextFile(options: BlobstoreReadTextFileOptions): Promise<string> {
    const data = await this.readFile(options);
    return decodeUtf8(data);
  }

  /**
   * Encode `content` as UTF-8 and write it to `filePath`.
   *
   * @param options - Options for this write.
   */
  writeTextFile(options: BlobstoreWriteTextFileOptions): Promise<void> {
    const { abortSignal, content, filePath } = options;
    return this.writeFile({
      abortSignal,
      data: encodeUtf8(content),
      filePath,
    });
  }

  /**
   * Delete one object.
   *
   * @param options - Options for this delete.
   */
  deleteFile(options: BlobstoreDeleteFileOptions): Promise<void> {
    return this.#adapter.deleteFile(options);
  }

  /**
   * Metadata for one object.
   *
   * @param options - Options for this stat.
   * @returns Size, modification time, and any recorded content metadata.
   */
  async stat(options: BlobstoreStatOptions): Promise<BlobstoreStat> {
    const stat = await this.#adapter.stat(options);
    return { ...stat, kind: "file" };
  }

  /**
   * Report whether `filePath` exists.
   *
   * Returns `false` only when `stat` throws `FileNotFoundError`. Any
   * other failure rejects.
   *
   * @param options - Options for this check.
   * @returns `true` when the object exists.
   */
  async fileExists(options: BlobstoreFileExistsOptions): Promise<boolean> {
    try {
      await this.stat({
        abortSignal: options.abortSignal,
        path: options.filePath,
      });
      return true;
    } catch (error) {
      if (error instanceof FileNotFoundError) {
        return false;
      }
      throw error;
    }
  }

  /**
   * Read many object bodies.
   *
   * `stopOnError: true` uses `adapter.readManyFiles` when the adapter
   * implements it, and otherwise reads each file path with at most
   * `maxConcurrency` calls in flight. The first failure rejects the call.
   * `stopOnError: false` (the default) reads each file path the same way and
   * records a failure on that path instead of rejecting the call. It does not
   * use `adapter.readManyFiles`, because that method rejects the whole batch.
   *
   * @param options - Options for this read.
   * @returns One entry per requested file path.
   */
  readManyFiles<StopOnError extends boolean | undefined = undefined>(
    options: BlobstoreReadManyFilesOptions & { stopOnError?: StopOnError }
  ): Promise<BatchResult<Uint8Array, StopOnError>>;
  async readManyFiles(
    options: BlobstoreReadManyFilesOptions
  ): Promise<
    Record<string, Uint8Array> | Record<string, OkOrError<Uint8Array>>
  > {
    const { abortSignal, filePaths } = options;
    const maxFileBytes = options.maxFileBytes ?? this.#maxFileBytes;
    const stopOnError = options.stopOnError ?? false;
    assertMaxFileBytes(maxFileBytes);
    if (filePaths.length === 0) {
      return createRecord<Uint8Array>();
    }
    if (stopOnError && this.#adapter.readManyFiles) {
      const bodies = await this.#adapter.readManyFiles({
        abortSignal,
        filePaths,
        maxFileBytes,
      });
      return recordCheckedBodies({ bodies, filePaths, maxFileBytes });
    }
    const bodies = await mapWithConcurrency({
      abortSignal,
      concurrency: this.#maxConcurrency,
      items: filePaths,
      run: (filePath) =>
        this.#readOne({ abortSignal, filePath, maxFileBytes, stopOnError }),
    });
    return recordReadResults({ bodies, filePaths, stopOnError });
  }

  async #readOne(options: {
    abortSignal?: AbortSignal;
    filePath: string;
    maxFileBytes: number;
    stopOnError: boolean;
  }): Promise<Uint8Array | unknown> {
    const { abortSignal, filePath, maxFileBytes, stopOnError } = options;
    try {
      return await this.readFile({ abortSignal, filePath, maxFileBytes });
    } catch (error) {
      if (stopOnError) {
        throw error;
      }
      return error;
    }
  }

  /**
   * Write many object bodies.
   *
   * `stopOnError: true` uses `adapter.writeManyFiles` when the adapter
   * implements it, and otherwise writes each file with at most
   * `maxConcurrency` calls in flight. The first failure rejects the call.
   * `stopOnError: false` (the default) writes each file the same way and
   * records a failure on that path instead of rejecting the call. It does not
   * use `adapter.writeManyFiles`, because that method rejects the whole batch.
   *
   * @param options - Options for this write.
   * @returns Nothing when `stopOnError` is `true`. Otherwise one `OkOrError`
   * per file path, with no `value` on success.
   */
  writeManyFiles<StopOnError extends boolean | undefined = undefined>(
    options: BlobstoreWriteManyFilesOptions & { stopOnError?: StopOnError }
  ): Promise<BatchResult<undefined, StopOnError>>;
  writeManyFiles(
    options: BlobstoreWriteManyFilesOptions
  ): Promise<SettledBatch> {
    const { abortSignal, files } = options;
    const stopOnError = options.stopOnError ?? false;
    const entries = Object.entries(files);
    return settleEach({
      abortSignal,
      concurrency: this.#maxConcurrency,
      filePathOf: ([filePath]) => filePath,
      items: entries,
      run: ([filePath, data]) =>
        this.#adapter.writeFile({
          abortSignal,
          data,
          filePath,
        }),
      runMany:
        stopOnError && this.#adapter.writeManyFiles
          ? () =>
              this.#adapter.writeManyFiles?.({
                abortSignal,
                files,
              })
          : undefined,
      stopOnError,
    });
  }

  /**
   * Read many objects and decode each body as UTF-8.
   *
   * `stopOnError` matches `readManyFiles`. A body that is not valid UTF-8
   * fails that file path the same way a read error does.
   *
   * @param options - Options for this read.
   * @returns One entry per requested file path.
   */
  readManyTextFiles<StopOnError extends boolean | undefined = undefined>(
    options: BlobstoreReadManyTextFilesOptions & { stopOnError?: StopOnError }
  ): Promise<BatchResult<string, StopOnError>>;
  async readManyTextFiles(
    options: BlobstoreReadManyTextFilesOptions
  ): Promise<Record<string, string> | Record<string, OkOrError<string>>> {
    if (options.stopOnError) {
      const bodies = await this.readManyFiles({
        ...options,
        stopOnError: true,
      });
      const record = createRecord<string>();
      for (const [filePath, data] of Object.entries(bodies)) {
        record[filePath] = decodeUtf8(data);
      }
      return record;
    }
    const bodies = await this.readManyFiles({
      ...options,
      stopOnError: false,
    });
    const record = createRecord<OkOrError<string>>();
    for (const [filePath, result] of Object.entries(bodies)) {
      if (!result.ok) {
        record[filePath] = result;
        continue;
      }
      try {
        record[filePath] = { ok: true, value: decodeUtf8(result.value) };
      } catch (error) {
        record[filePath] = { error, ok: false };
      }
    }
    return record;
  }

  /**
   * Encode each string as UTF-8 and write the bodies.
   *
   * @param options - Options for this write.
   */
  writeManyTextFiles<StopOnError extends boolean | undefined = undefined>(
    options: BlobstoreWriteManyTextFilesOptions & { stopOnError?: StopOnError }
  ): Promise<BatchResult<undefined, StopOnError>>;
  writeManyTextFiles(
    options: BlobstoreWriteManyTextFilesOptions
  ): Promise<SettledBatch> {
    const { abortSignal, files, stopOnError } = options;
    const encoded = createRecord<Uint8Array>();
    for (const [filePath, content] of Object.entries(files)) {
      encoded[filePath] = encodeUtf8(content);
    }
    return this.writeManyFiles({
      abortSignal,
      files: encoded,
      stopOnError,
    });
  }

  /**
   * Delete many file paths.
   *
   * `stopOnError: true` uses `adapter.deleteManyFiles` when the adapter
   * implements it, and otherwise deletes each file path with at most
   * `maxConcurrency` calls in flight. The first failure rejects the call.
   * `stopOnError: false` (the default) deletes each file path the same way and
   * records a failure on that path instead of rejecting the call. It does not
   * use `adapter.deleteManyFiles`, because that method rejects the whole batch.
   *
   * @param options - Options for this delete.
   * @returns Nothing when `stopOnError` is `true`. Otherwise one `OkOrError`
   * per file path, with no `value` on success.
   */
  deleteManyFiles<StopOnError extends boolean | undefined = undefined>(
    options: BlobstoreDeleteManyFilesOptions & { stopOnError?: StopOnError }
  ): Promise<BatchResult<undefined, StopOnError>>;
  deleteManyFiles(
    options: BlobstoreDeleteManyFilesOptions
  ): Promise<SettledBatch> {
    const { abortSignal, filePaths } = options;
    const stopOnError = options.stopOnError ?? false;
    return settleEach({
      abortSignal,
      concurrency: this.#maxConcurrency,
      filePathOf: (filePath) => filePath,
      items: filePaths,
      run: (filePath) => this.#adapter.deleteFile({ abortSignal, filePath }),
      runMany:
        stopOnError && this.#adapter.deleteManyFiles
          ? () => this.#adapter.deleteManyFiles?.({ abortSignal, filePaths })
          : undefined,
      stopOnError,
    });
  }
}

// biome-ignore lint/suspicious/noConfusingVoidType: implementation return covers a void success and a per-path record
type SettledBatch = void | Record<string, OkOrError<undefined>>;

async function settleEach<Item>(options: {
  abortSignal?: AbortSignal;
  concurrency: number;
  filePathOf: (item: Item) => string;
  items: readonly Item[];
  run: (item: Item) => Promise<void>;
  runMany?: () => Promise<void> | undefined;
  stopOnError: boolean;
}): Promise<SettledBatch> {
  const {
    abortSignal,
    concurrency,
    filePathOf,
    items,
    run,
    runMany,
    stopOnError,
  } = options;
  if (items.length === 0) {
    return stopOnError ? undefined : createRecord();
  }
  if (runMany) {
    await runMany();
    return;
  }
  const outcomes = await mapWithConcurrency({
    abortSignal,
    concurrency,
    items,
    run: async (item) => {
      try {
        await run(item);
        return { ok: true as const };
      } catch (error) {
        if (stopOnError) {
          throw error;
        }
        return { error, ok: false as const };
      }
    },
  });
  if (stopOnError) {
    return;
  }
  const record = createRecord<OkOrError<undefined>>();
  for (const [index, outcome] of outcomes.entries()) {
    const filePath = filePathOf(items[index] as Item);
    record[filePath] = outcome;
  }
  return record;
}

function recordCheckedBodies(options: {
  bodies: readonly Uint8Array[];
  filePaths: readonly string[];
  maxFileBytes: number;
}): Record<string, Uint8Array> {
  const { bodies, filePaths, maxFileBytes } = options;
  const record = createRecord<Uint8Array>();
  for (const [index, data] of bodies.entries()) {
    const filePath = filePaths[index];
    if (filePath === undefined) {
      throw new Error(`Missing filePath at index ${index}.`);
    }
    assertBodyWithinMaxFileBytes({ data, filePath, maxFileBytes });
    record[filePath] = data;
  }
  return record;
}

function recordReadResults(options: {
  bodies: readonly (Uint8Array | unknown)[];
  filePaths: readonly string[];
  stopOnError: boolean;
}): Record<string, Uint8Array> | Record<string, OkOrError<Uint8Array>> {
  const { bodies, filePaths, stopOnError } = options;
  if (stopOnError) {
    const record = createRecord<Uint8Array>();
    for (const [index, data] of bodies.entries()) {
      const filePath = filePathAt({ filePaths, index });
      record[filePath] = data as Uint8Array;
    }
    return record;
  }
  const record = createRecord<OkOrError<Uint8Array>>();
  for (const [index, data] of bodies.entries()) {
    const filePath = filePathAt({ filePaths, index });
    record[filePath] =
      data instanceof Uint8Array
        ? { ok: true, value: data }
        : { error: data, ok: false };
  }
  return record;
}

function filePathAt(options: {
  filePaths: readonly string[];
  index: number;
}): string {
  const filePath = options.filePaths[options.index];
  if (filePath === undefined) {
    throw new Error(`Missing filePath at index ${options.index}.`);
  }
  return filePath;
}
