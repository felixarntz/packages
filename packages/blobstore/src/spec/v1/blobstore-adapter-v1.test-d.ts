import type { BlobstoreAdapterV1 } from "./blobstore-adapter-v1";

type Assert<T extends true> = T;

type HasOptionalBatchMethods = Assert<
  undefined extends BlobstoreAdapterV1["readManyFiles"] ? true : false
>;

const withoutBatchMethods: BlobstoreAdapterV1 = {
  deleteFile: () => Promise.resolve(),
  readFile: () => Promise.resolve(new Uint8Array()),
  stat: () => Promise.resolve({ mtime: new Date(), size: 0 }),
  writeFile: () => Promise.resolve(),
};

const withBatchMethods: BlobstoreAdapterV1 = {
  ...withoutBatchMethods,
  deleteManyFiles: () => Promise.resolve(),
  readManyFiles: () => Promise.resolve([]),
  writeManyFiles: () => Promise.resolve(),
};

export type BlobstoreAdapterCases = [
  HasOptionalBatchMethods,
  Assert<typeof withoutBatchMethods extends BlobstoreAdapterV1 ? true : false>,
  Assert<typeof withBatchMethods extends BlobstoreAdapterV1 ? true : false>,
];
