/**
 * One value written by `set` or `setMany`.
 */
export interface KeyValueStoreAdapterV1SetEntry {
  /**
   * Seconds until this entry is absent. A positive integer. Omit it to store
   * the value with no expiry.
   */
  ttlSeconds?: number;
  /**
   * Stored string.
   */
  value: string;
}

/**
 * One entry returned by `listPrefix`.
 */
export interface KeyValueStoreAdapterV1ListedEntry {
  /**
   * Stored key.
   */
  key: string;
  /**
   * Stored string.
   */
  value: string;
}

/**
 * Options for `get`.
 */
export interface KeyValueStoreAdapterV1GetOptions {
  /**
   * Aborts the operation when the signal aborts. The adapter forwards this
   * value to the store client.
   */
  abortSignal?: AbortSignal;
  /**
   * Exact key to read.
   */
  key: string;
}

/**
 * Options for `set`.
 */
export interface KeyValueStoreAdapterV1SetOptions {
  /**
   * Aborts the operation when the signal aborts. The adapter forwards this
   * value to the store client.
   */
  abortSignal?: AbortSignal;
  /**
   * Exact key to replace.
   */
  key: string;
  /**
   * Seconds until this entry is absent. A positive integer. Omit it to store
   * the value with no expiry. A new value replaces any previous value and TTL.
   */
  ttlSeconds?: number;
  /**
   * Stored string.
   */
  value: string;
}

/**
 * Options for `delete`.
 */
export interface KeyValueStoreAdapterV1DeleteOptions {
  /**
   * Aborts the operation when the signal aborts. The adapter forwards this
   * value to the store client.
   */
  abortSignal?: AbortSignal;
  /**
   * Exact key to delete.
   */
  key: string;
}

/**
 * Options for `listPrefix`.
 */
export interface KeyValueStoreAdapterV1ListPrefixOptions {
  /**
   * Aborts the operation when the signal aborts. The adapter forwards this
   * value to the store client.
   */
  abortSignal?: AbortSignal;
  /**
   * Prefix to match with `startsWith`. An empty string matches every key.
   */
  prefix: string;
}

/**
 * Options for `getMany`.
 */
export interface KeyValueStoreAdapterV1GetManyOptions {
  /**
   * Aborts the operation when the signal aborts. The adapter forwards this
   * value to the store client.
   */
  abortSignal?: AbortSignal;
  /**
   * Exact keys to read. An empty list resolves to an empty record without
   * calling the store.
   */
  keys: readonly string[];
}

/**
 * Options for `setMany`.
 */
export interface KeyValueStoreAdapterV1SetManyOptions {
  /**
   * Aborts the operation when the signal aborts. The adapter forwards this
   * value to the store client.
   */
  abortSignal?: AbortSignal;
  /**
   * Values to store, keyed by exact key. An empty record completes without
   * calling the store.
   */
  entries: Record<string, KeyValueStoreAdapterV1SetEntry>;
}

/**
 * Options for `deleteMany`.
 */
export interface KeyValueStoreAdapterV1DeleteManyOptions {
  /**
   * Aborts the operation when the signal aborts. The adapter forwards this
   * value to the store client.
   */
  abortSignal?: AbortSignal;
  /**
   * Exact keys to delete. An empty list completes without calling the store.
   */
  keys: readonly string[];
}

/**
 * Lowest common denominator for one key-value store.
 *
 * Batch methods are optional. Implement one only when that store supports the
 * same batch operation natively. Do not implement a batch method by composing
 * single-key calls, including a loop, `Promise.all`, or a concurrency pool.
 * Omit the method. The consumer fills a missing batch method.
 *
 * A missing key and an expired entry are the same outcome. `get` resolves to
 * `undefined`. `getMany` and `listPrefix` omit that key. `delete` and
 * `deleteMany` resolve.
 */
export interface KeyValueStoreAdapterV1 {
  /**
   * Delete one key. Resolve when `key` is already missing or expired.
   */
  delete: (options: KeyValueStoreAdapterV1DeleteOptions) => Promise<void>;
  /**
   * Delete every key in one batch.
   *
   * Implement only when the store supports deleting many keys natively. Omit it
   * otherwise. Do not compose `delete` calls, including a loop, `Promise.all`,
   * or a concurrency pool.
   * A missing or expired key resolves. Reject if a delete fails for another reason.
   */
  deleteMany?: (
    options: KeyValueStoreAdapterV1DeleteManyOptions
  ) => Promise<void>;
  /**
   * Read one value. Resolve to `undefined` when `key` is missing or expired.
   */
  get: (
    options: KeyValueStoreAdapterV1GetOptions
  ) => Promise<string | undefined>;
  /**
   * Read every key in one batch.
   *
   * Implement only when the store supports reading many values natively. Omit
   * it otherwise. Do not compose `get` calls, including a loop, `Promise.all`,
   * or a concurrency pool.
   * Resolve to a record of the keys that are present. Omit missing and expired
   * keys. Reject if a read fails for another reason.
   */
  getMany?: (
    options: KeyValueStoreAdapterV1GetManyOptions
  ) => Promise<Record<string, string>>;
  /**
   * Read every present entry whose key starts with `prefix`.
   *
   * An empty prefix matches every key. Omit expired entries. Order is not
   * defined. Reject if the scan fails.
   */
  listPrefix: (
    options: KeyValueStoreAdapterV1ListPrefixOptions
  ) => Promise<KeyValueStoreAdapterV1ListedEntry[]>;
  /**
   * Replace one value and its TTL.
   */
  set: (options: KeyValueStoreAdapterV1SetOptions) => Promise<void>;
  /**
   * Replace every entry in one batch.
   *
   * Implement only when the store supports writing many values natively. Omit
   * it otherwise. Do not compose `set` calls, including a loop, `Promise.all`,
   * or a concurrency pool.
   * Each entry carries its own `ttlSeconds`. Reject if a write fails.
   */
  setMany?: (options: KeyValueStoreAdapterV1SetManyOptions) => Promise<void>;
}
