import type { KeyValueStoreAdapterV1 } from "./key-value-store-adapter-v1";

type Assert<T extends true> = T;

type HasOptionalBatchMethods = Assert<
  undefined extends KeyValueStoreAdapterV1["getMany"] ? true : false
>;

const withoutBatchMethods: KeyValueStoreAdapterV1 = {
  delete: () => Promise.resolve(),
  get: () => Promise.resolve(undefined),
  listPrefix: () => Promise.resolve([]),
  set: () => Promise.resolve(),
};

const withBatchMethods: KeyValueStoreAdapterV1 = {
  ...withoutBatchMethods,
  deleteMany: () => Promise.resolve(),
  getMany: () => Promise.resolve({}),
  setMany: () => Promise.resolve(),
};

export type KeyValueStoreAdapterCases = [
  HasOptionalBatchMethods,
  Assert<
    typeof withoutBatchMethods extends KeyValueStoreAdapterV1 ? true : false
  >,
  Assert<typeof withBatchMethods extends KeyValueStoreAdapterV1 ? true : false>,
];
