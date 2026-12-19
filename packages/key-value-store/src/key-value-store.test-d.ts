import type {
  KeyValueStore,
  KeyValueStoreDeleteManyOptions,
  KeyValueStoreDeleteOptions,
  KeyValueStoreGetManyOptions,
  KeyValueStoreGetOptions,
  KeyValueStoreListedEntry,
  KeyValueStoreListPrefixOptions,
  KeyValueStoreSetEntry,
  KeyValueStoreSetManyOptions,
  KeyValueStoreSetOptions,
} from "./key-value-store";
import type { OkOrError } from "./ok-or-error";
import type {
  KeyValueStoreAdapterV1DeleteManyOptions,
  KeyValueStoreAdapterV1DeleteOptions,
  KeyValueStoreAdapterV1GetManyOptions,
  KeyValueStoreAdapterV1GetOptions,
  KeyValueStoreAdapterV1ListedEntry,
  KeyValueStoreAdapterV1ListPrefixOptions,
  KeyValueStoreAdapterV1SetEntry,
  KeyValueStoreAdapterV1SetManyOptions,
  KeyValueStoreAdapterV1SetOptions,
} from "./spec";

type Assert<T extends true> = T;

/**
 * `Consumer` is accepted everywhere `Spec` is required.
 */
type WorksWithSpec<Consumer, Spec> = [Consumer] extends [Spec] ? true : false;

export type ConsumerSpecCases = [
  Assert<WorksWithSpec<KeyValueStoreSetEntry, KeyValueStoreAdapterV1SetEntry>>,
  Assert<
    WorksWithSpec<KeyValueStoreListedEntry, KeyValueStoreAdapterV1ListedEntry>
  >,
  Assert<
    WorksWithSpec<KeyValueStoreGetOptions, KeyValueStoreAdapterV1GetOptions>
  >,
  Assert<
    WorksWithSpec<KeyValueStoreSetOptions, KeyValueStoreAdapterV1SetOptions>
  >,
  Assert<
    WorksWithSpec<
      KeyValueStoreDeleteOptions,
      KeyValueStoreAdapterV1DeleteOptions
    >
  >,
  Assert<
    WorksWithSpec<
      KeyValueStoreListPrefixOptions,
      KeyValueStoreAdapterV1ListPrefixOptions
    >
  >,
  Assert<
    WorksWithSpec<
      KeyValueStoreGetManyOptions,
      KeyValueStoreAdapterV1GetManyOptions
    >
  >,
  Assert<
    WorksWithSpec<
      KeyValueStoreSetManyOptions,
      KeyValueStoreAdapterV1SetManyOptions
    >
  >,
  Assert<
    WorksWithSpec<
      KeyValueStoreDeleteManyOptions,
      KeyValueStoreAdapterV1DeleteManyOptions
    >
  >,
];

export async function batchReturnTypes(store: KeyValueStore): Promise<{
  deleted: Record<string, OkOrError<undefined>>;
  present: Record<string, string>;
  read: Record<string, OkOrError<string>>;
  written: Record<string, OkOrError<undefined>>;
}> {
  return {
    deleted: await store.deleteMany({ keys: ["a"] }),
    present: await store.getMany({ keys: ["a"], stopOnError: true }),
    read: await store.getMany({ keys: ["a"] }),
    written: await store.setMany({ entries: {} }),
  };
}

export function stoppedBatchReturns(store: KeyValueStore): Promise<void> {
  return store
    .setMany({ entries: {}, stopOnError: true })
    .then(() => store.deleteMany({ keys: ["a"], stopOnError: true }));
}
