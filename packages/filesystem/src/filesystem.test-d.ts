import type { BlobstoreStat } from "@felixarntz/blobstore";
import type {
  BlobstoreAdapterV1DeleteFileOptions,
  BlobstoreAdapterV1DeleteManyFilesOptions,
  BlobstoreAdapterV1ReadFileOptions,
  BlobstoreAdapterV1ReadManyFilesOptions,
  BlobstoreAdapterV1WriteFileOptions,
  BlobstoreAdapterV1WriteManyFilesOptions,
} from "@felixarntz/blobstore/spec";

import type {
  FilesystemDirectoryEntry,
  FilesystemStat,
  FilesystemStatOptions,
} from "./filesystem";
import type {
  FilesystemAdapterV1DeleteFileOptions,
  FilesystemAdapterV1DeleteManyFilesOptions,
  FilesystemAdapterV1ReadFileOptions,
  FilesystemAdapterV1ReadManyFilesOptions,
  FilesystemAdapterV1StatOptions,
  FilesystemAdapterV1WriteFileOptions,
  FilesystemAdapterV1WriteManyFilesOptions,
  FilesystemDirectoryEntryV1,
  FilesystemStatV1,
} from "./spec";

type Assert<T extends true> = T;
type WorksWith<Left, Right> = [Left] extends [Right] ? true : false;

export type FilesystemSpecCases = [
  Assert<WorksWith<FilesystemStat, BlobstoreStat>>,
  Assert<WorksWith<FilesystemStat, FilesystemStatV1>>,
  Assert<WorksWith<FilesystemStatOptions, FilesystemAdapterV1StatOptions>>,
  Assert<WorksWith<FilesystemDirectoryEntry, FilesystemDirectoryEntryV1>>,
  Assert<
    WorksWith<
      FilesystemAdapterV1DeleteFileOptions,
      BlobstoreAdapterV1DeleteFileOptions
    >
  >,
  Assert<
    WorksWith<
      FilesystemAdapterV1ReadFileOptions,
      BlobstoreAdapterV1ReadFileOptions
    >
  >,
  Assert<
    WorksWith<
      FilesystemAdapterV1WriteFileOptions,
      BlobstoreAdapterV1WriteFileOptions
    >
  >,
  Assert<
    WorksWith<
      FilesystemAdapterV1ReadManyFilesOptions,
      BlobstoreAdapterV1ReadManyFilesOptions
    >
  >,
  Assert<
    WorksWith<
      FilesystemAdapterV1WriteManyFilesOptions,
      BlobstoreAdapterV1WriteManyFilesOptions
    >
  >,
  Assert<
    WorksWith<
      FilesystemAdapterV1DeleteManyFilesOptions,
      BlobstoreAdapterV1DeleteManyFilesOptions
    >
  >,
];
