import type {
  Blobstore,
  BlobstoreDeleteFileOptions,
  BlobstoreDeleteManyFilesOptions,
  BlobstoreReadFileOptions,
  BlobstoreReadManyFilesOptions,
  BlobstoreStat,
  BlobstoreStatOptions,
  BlobstoreWriteFileOptions,
  BlobstoreWriteManyFilesOptions,
} from "./blobstore";
import type { OkOrError } from "./ok-or-error";
import type {
  BlobstoreAdapterV1DeleteFileOptions,
  BlobstoreAdapterV1DeleteManyFilesOptions,
  BlobstoreAdapterV1ReadFileOptions,
  BlobstoreAdapterV1ReadManyFilesOptions,
  BlobstoreAdapterV1StatOptions,
  BlobstoreAdapterV1WriteFileOptions,
  BlobstoreAdapterV1WriteManyFilesOptions,
  BlobstoreStatV1,
} from "./spec";

type Assert<T extends true> = T;

/**
 * `Consumer` is accepted everywhere `Spec` is required.
 */
type WorksWithSpec<Consumer, Spec> = [Consumer] extends [Spec] ? true : false;

export type ConsumerSpecCases = [
  Assert<WorksWithSpec<BlobstoreStat, BlobstoreStatV1>>,
  Assert<
    WorksWithSpec<
      BlobstoreDeleteFileOptions,
      BlobstoreAdapterV1DeleteFileOptions
    >
  >,
  Assert<
    WorksWithSpec<BlobstoreReadFileOptions, BlobstoreAdapterV1ReadFileOptions>
  >,
  Assert<WorksWithSpec<BlobstoreStatOptions, BlobstoreAdapterV1StatOptions>>,
  Assert<
    WorksWithSpec<BlobstoreWriteFileOptions, BlobstoreAdapterV1WriteFileOptions>
  >,
  Assert<
    WorksWithSpec<
      BlobstoreReadManyFilesOptions,
      BlobstoreAdapterV1ReadManyFilesOptions
    >
  >,
  Assert<
    WorksWithSpec<
      BlobstoreWriteManyFilesOptions,
      BlobstoreAdapterV1WriteManyFilesOptions
    >
  >,
  Assert<
    WorksWithSpec<
      BlobstoreDeleteManyFilesOptions,
      BlobstoreAdapterV1DeleteManyFilesOptions
    >
  >,
];

export async function readManyReturnTypes(store: Blobstore): Promise<{
  bytes: Record<string, Uint8Array>;
  deleted: Record<string, OkOrError<undefined>>;
  mixed: Record<string, OkOrError<Uint8Array>>;
  text: Record<string, OkOrError<string>>;
  textBytes: Record<string, string>;
  written: Record<string, OkOrError<undefined>>;
}> {
  return {
    bytes: await store.readManyFiles({
      filePaths: ["a"],
      stopOnError: true,
    }),
    deleted: await store.deleteManyFiles({ filePaths: ["a"] }),
    mixed: await store.readManyFiles({ filePaths: ["a"] }),
    text: await store.readManyTextFiles({ filePaths: ["a"] }),
    textBytes: await store.readManyTextFiles({
      filePaths: ["a"],
      stopOnError: true,
    }),
    written: await store.writeManyFiles({ files: {} }),
  };
}

export function stoppedBatchReturns(store: Blobstore): Promise<void> {
  return store
    .writeManyFiles({ files: {}, stopOnError: true })
    .then(() => store.writeManyTextFiles({ files: {}, stopOnError: true }))
    .then(() => store.deleteManyFiles({ filePaths: ["a"], stopOnError: true }));
}
