import {
  FileNotFoundError,
  FileTooLargeError,
} from "@felixarntz/blobstore/errors";
import type {
  BlobstoreAdapterV1,
  BlobstoreAdapterV1DeleteFileOptions,
  BlobstoreAdapterV1DeleteManyFilesOptions,
  BlobstoreAdapterV1ReadFileOptions,
  BlobstoreAdapterV1StatOptions,
  BlobstoreAdapterV1WriteFileOptions,
  BlobstoreStatV1,
} from "@felixarntz/blobstore/spec";
import { BlobNotFoundError, del, get, head, put } from "@vercel/blob";

/**
 * Options for `createVercelBlobstore`.
 */
export interface CreateVercelBlobstoreAdapterOptions {
  /**
   * Whether objects are readable without authentication.
   * Omit it to use `"private"`.
   */
  access?: "public" | "private";
}

/**
 * `BlobstoreAdapterV1` backed by Vercel Blob.
 *
 * Credentials come from `BLOB_READ_WRITE_TOKEN`, or from Vercel OIDC with
 * `BLOB_STORE_ID`. This adapter does not accept a token argument.
 */
export class VercelBlobstoreAdapter implements BlobstoreAdapterV1 {
  /**
   * Access level sent to `put` and `get`.
   */
  readonly #access: "public" | "private";

  /**
   * @param options - Adapter configuration.
   */
  constructor(options: CreateVercelBlobstoreAdapterOptions = {}) {
    this.#access = options.access ?? "private";
  }

  /**
   * Delete one object. A missing object resolves.
   *
   * @param options - Options for this delete.
   */
  // biome-ignore lint/style/useThisInClassMethods: delete does not use the access level
  async deleteFile(
    options: BlobstoreAdapterV1DeleteFileOptions
  ): Promise<void> {
    await ignoreMissing(() =>
      del(options.filePath, { abortSignal: options.abortSignal })
    );
  }

  /**
   * Delete every file path in one request. A missing path resolves.
   *
   * @param options - Options for this delete.
   */
  // biome-ignore lint/style/useThisInClassMethods: delete does not use the access level
  async deleteManyFiles(
    options: BlobstoreAdapterV1DeleteManyFilesOptions
  ): Promise<void> {
    if (options.filePaths.length === 0) {
      return;
    }
    await ignoreMissing(() =>
      del([...options.filePaths], { abortSignal: options.abortSignal })
    );
  }

  /**
   * Read one object body.
   *
   * @param options - Options for this read.
   * @returns The object bytes.
   */
  async readFile(
    options: BlobstoreAdapterV1ReadFileOptions
  ): Promise<Uint8Array> {
    const result = await get(options.filePath, {
      abortSignal: options.abortSignal,
      access: this.#access,
    });
    if (!result) {
      throw new FileNotFoundError({ filePath: options.filePath });
    }
    if (result.statusCode !== 200) {
      throw new Error(
        `Vercel Blob returned status ${result.statusCode} for ${options.filePath}.`
      );
    }
    if (
      exceedsLimit({
        maxFileBytes: options.maxFileBytes,
        size: result.blob.size,
      })
    ) {
      throw new FileTooLargeError({
        filePath: options.filePath,
        maxFileBytes: options.maxFileBytes ?? 0,
        size: result.blob.size,
      });
    }
    return readStream({
      filePath: options.filePath,
      maxFileBytes: options.maxFileBytes,
      stream: result.stream,
    });
  }

  /**
   * Metadata for one object.
   *
   * @param options - Options for this stat.
   * @returns Size, modification time, and recorded content metadata.
   */
  // biome-ignore lint/style/useThisInClassMethods: head does not use the access level
  async stat(options: BlobstoreAdapterV1StatOptions): Promise<BlobstoreStatV1> {
    try {
      const result = await head(options.path, {
        abortSignal: options.abortSignal,
      });
      return {
        cacheControl: result.cacheControl,
        contentDisposition: result.contentDisposition,
        contentType: result.contentType,
        etag: result.etag,
        mtime: result.uploadedAt,
        size: result.size,
      };
    } catch (error) {
      if (error instanceof BlobNotFoundError) {
        // biome-ignore lint/style/useErrorCause: FileNotFoundError forwards cause to Error
        throw new FileNotFoundError({ cause: error, filePath: options.path });
      }
      throw error;
    }
  }

  /**
   * Write one object body, replacing any existing value at `filePath`.
   *
   * @param options - Options for this write.
   */
  async writeFile(options: BlobstoreAdapterV1WriteFileOptions): Promise<void> {
    await put(options.filePath, new Blob([options.data]), {
      abortSignal: options.abortSignal,
      access: this.#access,
      allowOverwrite: true,
    });
  }
}

async function ignoreMissing(run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch (error) {
    if (error instanceof BlobNotFoundError) {
      return;
    }
    throw error;
  }
}

function exceedsLimit(options: {
  maxFileBytes?: number;
  size: number;
}): boolean {
  const { maxFileBytes, size } = options;
  return maxFileBytes !== undefined && maxFileBytes > 0 && size > maxFileBytes;
}

async function readStream(options: {
  filePath: string;
  maxFileBytes?: number;
  stream: ReadableStream<Uint8Array>;
}): Promise<Uint8Array> {
  const reader = options.stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  const readNext = async (): Promise<void> => {
    const { done, value } = await reader.read();
    if (done) {
      return;
    }
    total += value.byteLength;
    if (exceedsLimit({ maxFileBytes: options.maxFileBytes, size: total })) {
      await reader.cancel();
      throw new FileTooLargeError({
        filePath: options.filePath,
        maxFileBytes: options.maxFileBytes ?? 0,
        size: total,
      });
    }
    chunks.push(value);
    await readNext();
  };
  await readNext();
  const data = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    data.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return data;
}
