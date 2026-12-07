import type { Dirent, Stats } from "node:fs";
import {
  copyFile,
  type FileHandle,
  mkdir,
  open,
  readdir,
  rename,
  rm,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import {
  DirectoryNotEmptyError,
  DirectoryNotFoundError,
  FileNotFoundError,
  FileTooLargeError,
  NotADirectoryError,
} from "@felixarntz/filesystem/errors";
import type {
  FilesystemAdapterV1,
  FilesystemAdapterV1AddDirectoryOptions,
  FilesystemAdapterV1CopyFileOptions,
  FilesystemAdapterV1DeleteFileOptions,
  FilesystemAdapterV1ListDirectoryOptions,
  FilesystemAdapterV1ReadFileOptions,
  FilesystemAdapterV1ReadFileStreamOptions,
  FilesystemAdapterV1RemoveDirectoryOptions,
  FilesystemAdapterV1RenameOptions,
  FilesystemAdapterV1StatOptions,
  FilesystemAdapterV1WriteFileOptions,
  FilesystemAdapterV1WriteFileStreamOptions,
  FilesystemDirectoryEntryV1,
  FilesystemEntryKindV1,
  FilesystemStatV1,
} from "@felixarntz/filesystem/spec";

const READ_CHUNK_BYTES = 64 * 1024;

/**
 * Options for `createNodeFilesystem`.
 */
export interface NodeFilesystemAdapterOptions {
  /**
   * Working directory for relative paths. Absolute paths ignore this value.
   */
  cwd?: string;
}

/**
 * `FilesystemAdapterV1` backed by `node:fs/promises`.
 *
 * Relative paths resolve against `cwd`. Absolute paths are used as given.
 * Symlinks are followed. Batch methods are omitted because Node has no native
 * multi-file read, write, or delete.
 */
export class NodeFilesystemAdapter implements FilesystemAdapterV1 {
  /**
   * Working directory captured when this adapter was created.
   */
  readonly #cwd: string;

  /**
   * @param options - Adapter configuration.
   */
  constructor(options: NodeFilesystemAdapterOptions = {}) {
    this.#cwd = options.cwd ?? process.cwd();
  }

  /**
   * Working directory used to resolve relative paths.
   */
  get cwd(): string {
    return this.#cwd;
  }

  /**
   * Create a directory and any missing parents.
   *
   * @param options - Options for this create.
   */
  async addDirectory(
    options: FilesystemAdapterV1AddDirectoryOptions
  ): Promise<void> {
    try {
      await mkdir(this.#resolve(options.directoryPath), { recursive: true });
    } catch (error) {
      if (nodeCode(error) === "EEXIST") {
        throw new NotADirectoryError({
          cause: error,
          directoryPath: options.directoryPath,
        });
      }
      throw error;
    }
  }

  /**
   * Copy one file, replacing an existing file.
   *
   * @param options - Options for this copy.
   */
  async copyFile(options: FilesystemAdapterV1CopyFileOptions): Promise<void> {
    const oldPath = this.#resolve(options.oldFilePath);
    const newPath = this.#resolve(options.newFilePath);
    try {
      await copyFile(oldPath, newPath);
    } catch (error) {
      if (nodeCode(error) === "ENOENT") {
        throw new FileNotFoundError({
          cause: error,
          filePath: options.oldFilePath,
        });
      }
      if (nodeCode(error) === "EISDIR" || nodeCode(error) === "ENOTSUP") {
        await throwIfDirectoryOperand({
          cause: error,
          newFilePath: options.newFilePath,
          newPath,
          oldFilePath: options.oldFilePath,
          oldPath,
        });
      }
      throw error;
    }
  }

  /**
   * Delete one file.
   *
   * @param options - Options for this delete.
   */
  async deleteFile(
    options: FilesystemAdapterV1DeleteFileOptions
  ): Promise<void> {
    const resolved = this.#resolve(options.filePath);
    try {
      await unlink(resolved);
    } catch (error) {
      if (nodeCode(error) === "ENOENT") {
        throw new FileNotFoundError({
          cause: error,
          filePath: options.filePath,
        });
      }
      if (nodeCode(error) === "EISDIR" || nodeCode(error) === "EPERM") {
        await throwIfDirectory({
          cause: error,
          directoryPath: options.filePath,
          resolved,
        });
      }
      throw error;
    }
  }

  /**
   * List one directory level.
   *
   * @param options - Options for this list.
   * @returns Entries in the directory, without the directory itself.
   */
  async listDirectory(
    options: FilesystemAdapterV1ListDirectoryOptions
  ): Promise<FilesystemDirectoryEntryV1[]> {
    let dirents: Dirent[];
    try {
      dirents = await readdir(this.#resolve(options.directoryPath), {
        withFileTypes: true,
      });
    } catch (error) {
      throw mapDirectoryError({
        directoryPath: options.directoryPath,
        error,
      });
    }
    const entries = await Promise.all(
      dirents.map(async (dirent) => {
        const entryPath = join(options.directoryPath, dirent.name);
        if (dirent.isSymbolicLink()) {
          const kind = await this.#symlinkKind(entryPath);
          if (kind === undefined) {
            return;
          }
          return { kind, name: dirent.name, path: entryPath };
        }
        return {
          kind: kindFromDirent(dirent),
          name: dirent.name,
          path: entryPath,
        };
      })
    );
    return entries.filter((entry) => entry !== undefined);
  }

  /**
   * Read one file body.
   *
   * @param options - Options for this read.
   * @returns The file bytes.
   */
  async readFile(
    options: FilesystemAdapterV1ReadFileOptions
  ): Promise<Uint8Array> {
    throwIfAborted(options.abortSignal);
    const handle = await openFile({
      filePath: options.filePath,
      resolved: this.#resolve(options.filePath),
    });
    try {
      const info = await handle.stat();
      const maxFileBytes = options.maxFileBytes ?? 0;
      if (maxFileBytes > 0 && info.size > maxFileBytes) {
        throw new FileTooLargeError({
          filePath: options.filePath,
          maxFileBytes,
          size: info.size,
        });
      }
      return await readHandle({
        abortSignal: options.abortSignal,
        filePath: options.filePath,
        handle,
        maxFileBytes,
      });
    } finally {
      await handle.close();
    }
  }

  /**
   * Read one file as a byte stream.
   *
   * @param options - Options for this read.
   * @returns A stream of the file bytes.
   */
  async readFileStream(
    options: FilesystemAdapterV1ReadFileStreamOptions
  ): Promise<ReadableStream<Uint8Array>> {
    throwIfAborted(options.abortSignal);
    const handle = await openFile({
      filePath: options.filePath,
      resolved: this.#resolve(options.filePath),
    });
    const info = await handle.stat();
    const maxFileBytes = options.maxFileBytes ?? 0;
    if (maxFileBytes > 0 && info.size > maxFileBytes) {
      await handle.close();
      throw new FileTooLargeError({
        filePath: options.filePath,
        maxFileBytes,
        size: info.size,
      });
    }
    const source = handle.readableWebStream({
      autoClose: true,
    }) as ReadableStream<Uint8Array>;
    return capStream({
      abortSignal: options.abortSignal,
      filePath: options.filePath,
      maxFileBytes,
      source,
    });
  }

  /**
   * Delete a directory and its entries.
   *
   * @param options - Options for this delete.
   */
  async removeDirectory(
    options: FilesystemAdapterV1RemoveDirectoryOptions
  ): Promise<void> {
    const resolved = this.#resolve(options.directoryPath);
    let info: Stats;
    try {
      info = await stat(resolved);
    } catch (error) {
      throw mapDirectoryError({
        directoryPath: options.directoryPath,
        error,
      });
    }
    if (!info.isDirectory()) {
      throw new NotADirectoryError({
        directoryPath: options.directoryPath,
      });
    }
    try {
      await rm(resolved, { recursive: true });
    } catch (error) {
      throw mapDirectoryError({
        directoryPath: options.directoryPath,
        error,
      });
    }
  }

  /**
   * Move a file or directory to `newFilePath`.
   *
   * @param options - Options for this rename.
   */
  async rename(options: FilesystemAdapterV1RenameOptions): Promise<void> {
    const newPath = this.#resolve(options.newFilePath);
    try {
      await rename(this.#resolve(options.oldFilePath), newPath);
    } catch (error) {
      if (nodeCode(error) === "ENOENT") {
        throw new FileNotFoundError({
          cause: error,
          filePath: options.oldFilePath,
        });
      }
      if (nodeCode(error) === "ENOTEMPTY") {
        throw new DirectoryNotEmptyError({
          cause: error,
          directoryPath: options.newFilePath,
        });
      }
      if (nodeCode(error) === "EISDIR") {
        await throwIfNonEmptyDirectory({
          cause: error,
          directoryPath: options.newFilePath,
          resolved: newPath,
        });
      }
      throw error;
    }
  }

  /**
   * Metadata for one path.
   *
   * @param options - Options for this stat.
   * @returns Metadata for the target.
   */
  async stat(
    options: FilesystemAdapterV1StatOptions
  ): Promise<FilesystemStatV1> {
    try {
      const info = await stat(this.#resolve(options.path));
      return statResult(info);
    } catch (error) {
      if (nodeCode(error) === "ENOENT") {
        throw new FileNotFoundError({
          cause: error,
          filePath: options.path,
        });
      }
      throw error;
    }
  }

  /**
   * Write one file body, replacing any existing file.
   *
   * @param options - Options for this write.
   */
  async writeFile(options: FilesystemAdapterV1WriteFileOptions): Promise<void> {
    try {
      await writeFile(this.#resolve(options.filePath), options.data, {
        signal: options.abortSignal,
      });
    } catch (error) {
      throw mapFileWriteError({
        error,
        filePath: options.filePath,
      });
    }
  }

  /**
   * Write one file from a byte stream, replacing any existing file.
   *
   * @param options - Options for this write.
   */
  async writeFileStream(
    options: FilesystemAdapterV1WriteFileStreamOptions
  ): Promise<void> {
    try {
      await writeFile(this.#resolve(options.filePath), options.data, {
        signal: options.abortSignal,
      });
    } catch (error) {
      throw mapFileWriteError({
        error,
        filePath: options.filePath,
      });
    }
  }

  /**
   * Resolve `path` against this adapter's working directory.
   */
  #resolve(path: string): string {
    return isAbsolute(path) ? path : resolve(this.#cwd, path);
  }

  /**
   * Follow one symlink and return the target kind.
   *
   * A broken symlink is missing and returns `undefined`.
   */
  async #symlinkKind(
    entryPath: string
  ): Promise<FilesystemEntryKindV1 | undefined> {
    try {
      const target = await this.stat({ path: entryPath });
      return target.kind;
    } catch (error) {
      if (error instanceof FileNotFoundError) {
        return undefined;
      }
      throw error;
    }
  }
}

function kindFromDirent(dirent: Dirent): FilesystemEntryKindV1 {
  if (dirent.isFile()) {
    return "file";
  }
  if (dirent.isDirectory()) {
    return "directory";
  }
  return "other";
}

function statResult(info: Stats): FilesystemStatV1 {
  let kind: FilesystemEntryKindV1 = "other";
  if (info.isFile()) {
    kind = "file";
  } else if (info.isDirectory()) {
    kind = "directory";
  }
  return {
    kind,
    mtime: info.mtime,
    size: info.size,
  };
}

function nodeCode(error: unknown): string | undefined {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
  ) {
    return error.code;
  }
  return undefined;
}

function throwIfAborted(abortSignal: AbortSignal | undefined): void {
  if (abortSignal?.aborted) {
    throw abortSignal.reason;
  }
}

async function openFile(options: {
  filePath: string;
  resolved: string;
}): Promise<FileHandle> {
  try {
    return await open(options.resolved, "r");
  } catch (error) {
    if (nodeCode(error) === "ENOENT") {
      throw new FileNotFoundError({
        cause: error,
        filePath: options.filePath,
      });
    }
    if (nodeCode(error) === "EISDIR") {
      throw new NotADirectoryError({
        cause: error,
        directoryPath: options.filePath,
      });
    }
    throw error;
  }
}

async function readHandle(options: {
  abortSignal?: AbortSignal;
  filePath: string;
  handle: FileHandle;
  maxFileBytes: number;
}): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let total = 0;
  const buffer = new Uint8Array(READ_CHUNK_BYTES);
  let bytesRead = READ_CHUNK_BYTES;
  while (bytesRead > 0) {
    throwIfAborted(options.abortSignal);
    // biome-ignore lint/performance/noAwaitInLoops: the next read depends on the previous position
    ({ bytesRead } = await options.handle.read(buffer, 0, buffer.length, null));
    if (bytesRead === 0) {
      break;
    }
    total += bytesRead;
    if (options.maxFileBytes > 0 && total > options.maxFileBytes) {
      throw new FileTooLargeError({
        filePath: options.filePath,
        maxFileBytes: options.maxFileBytes,
      });
    }
    chunks.push(buffer.slice(0, bytesRead));
  }
  const data = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    data.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return data;
}

function capStream(options: {
  abortSignal?: AbortSignal;
  filePath: string;
  maxFileBytes: number;
  source: ReadableStream<Uint8Array>;
}): ReadableStream<Uint8Array> {
  const reader = options.source.getReader();
  let total = 0;
  return new ReadableStream({
    async cancel() {
      await reader.cancel();
    },
    async pull(controller) {
      try {
        throwIfAborted(options.abortSignal);
        const { done, value } = await reader.read();
        if (done) {
          controller.close();
          return;
        }
        total += value.byteLength;
        if (options.maxFileBytes > 0 && total > options.maxFileBytes) {
          await reader.cancel();
          controller.error(
            new FileTooLargeError({
              filePath: options.filePath,
              maxFileBytes: options.maxFileBytes,
            })
          );
          return;
        }
        controller.enqueue(value);
      } catch (error) {
        controller.error(error);
        await reader.cancel();
      }
    },
  });
}

function mapDirectoryError(options: {
  directoryPath: string;
  error: unknown;
}): unknown {
  if (nodeCode(options.error) === "ENOENT") {
    return new DirectoryNotFoundError({
      cause: options.error,
      directoryPath: options.directoryPath,
    });
  }
  if (nodeCode(options.error) === "ENOTDIR") {
    return new NotADirectoryError({
      cause: options.error,
      directoryPath: options.directoryPath,
    });
  }
  return options.error;
}

function mapFileWriteError(options: {
  error: unknown;
  filePath: string;
}): unknown {
  if (nodeCode(options.error) === "EISDIR") {
    return new NotADirectoryError({
      cause: options.error,
      directoryPath: options.filePath,
    });
  }
  return options.error;
}

async function throwIfDirectory(options: {
  cause: unknown;
  directoryPath: string;
  resolved: string;
}): Promise<void> {
  let info: Stats;
  try {
    info = await stat(options.resolved);
  } catch {
    return;
  }
  if (info.isDirectory()) {
    throw new NotADirectoryError({
      cause: options.cause,
      directoryPath: options.directoryPath,
    });
  }
}

async function throwIfDirectoryOperand(options: {
  cause: unknown;
  newFilePath: string;
  newPath: string;
  oldFilePath: string;
  oldPath: string;
}): Promise<void> {
  const oldInfo = await statIfExists(options.oldPath);
  if (oldInfo?.isDirectory()) {
    throw new NotADirectoryError({
      cause: options.cause,
      directoryPath: options.oldFilePath,
    });
  }
  const newInfo = await statIfExists(options.newPath);
  if (newInfo?.isDirectory()) {
    throw new NotADirectoryError({
      cause: options.cause,
      directoryPath: options.newFilePath,
    });
  }
}

async function throwIfNonEmptyDirectory(options: {
  cause: unknown;
  directoryPath: string;
  resolved: string;
}): Promise<void> {
  let info: Stats;
  try {
    info = await stat(options.resolved);
  } catch {
    return;
  }
  if (!info.isDirectory()) {
    return;
  }
  const entries = await readdir(options.resolved);
  if (entries.length > 0) {
    throw new DirectoryNotEmptyError({
      cause: options.cause,
      directoryPath: options.directoryPath,
    });
  }
}

async function statIfExists(resolved: string): Promise<Stats | undefined> {
  try {
    return await stat(resolved);
  } catch {
    return undefined;
  }
}
