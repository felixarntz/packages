import { createRecord } from "@felixarntz/record";
import type { BatchResult, OkOrError } from "./ok-or-error";
import type { KeyValueStoreAdapterV1 } from "./spec";
import { mapWithConcurrency } from "./util/map-with-concurrency";
import { assertTtlSeconds } from "./util/ttl";

/**
 * Default cap on single-key calls in flight when an adapter omits a batch method.
 */
export const DEFAULT_MAX_CONCURRENCY = 8;

/**
 * Options for `keyValueStore` and the `KeyValueStore` constructor.
 */
export interface KeyValueStoreOptions {
  /**
   * Adapter this store delegates single-key I/O to.
   */
  adapter: KeyValueStoreAdapterV1;
  /**
   * Maximum number of single-key calls in flight when the adapter omits a
   * batch method. An integer greater than or equal to 1. Omit it to use
   * `DEFAULT_MAX_CONCURRENCY`.
   */
  maxConcurrency?: number;
}

/**
 * One value written by `setMany`.
 */
export interface KeyValueStoreSetEntry {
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
export interface KeyValueStoreListedEntry {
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
export interface KeyValueStoreGetOptions {
  /**
   * Aborts the operation when the signal aborts. Forwarded to the adapter.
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
export interface KeyValueStoreSetOptions {
  /**
   * Aborts the operation when the signal aborts. Forwarded to the adapter.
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
export interface KeyValueStoreDeleteOptions {
  /**
   * Aborts the operation when the signal aborts. Forwarded to the adapter.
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
export interface KeyValueStoreListPrefixOptions {
  /**
   * Aborts the operation when the signal aborts. Forwarded to the adapter.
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
export interface KeyValueStoreGetManyOptions {
  /**
   * Aborts the operation when the signal aborts. Forwarded to the adapter.
   */
  abortSignal?: AbortSignal;
  /**
   * Exact keys to read. An empty list resolves to an empty record without
   * calling the store.
   */
  keys: readonly string[];
  /**
   * When `true`, the first failed read rejects the call.
   * When `false` or omitted, the call resolves and each failed key maps to an
   * `OkOrError`. Absent keys are omitted in both modes.
   */
  stopOnError?: boolean;
}

/**
 * Options for `setMany`.
 */
export interface KeyValueStoreSetManyOptions {
  /**
   * Aborts the operation when the signal aborts. Forwarded to the adapter.
   */
  abortSignal?: AbortSignal;
  /**
   * Values to store, keyed by exact key. An empty record resolves without
   * calling the store. Each entry carries its own `ttlSeconds`.
   */
  entries: Record<string, KeyValueStoreSetEntry>;
  /**
   * When `true`, the first failed write rejects the call.
   * When `false` or omitted, the call resolves and each key maps to an
   * `OkOrError<undefined>`.
   */
  stopOnError?: boolean;
}

/**
 * Options for `deleteMany`.
 */
export interface KeyValueStoreDeleteManyOptions {
  /**
   * Aborts the operation when the signal aborts. Forwarded to the adapter.
   */
  abortSignal?: AbortSignal;
  /**
   * Exact keys to delete. An empty list resolves without calling the store.
   */
  keys: readonly string[];
  /**
   * When `true`, the first failed delete rejects the call.
   * When `false` or omitted, the call resolves and each key maps to an
   * `OkOrError<undefined>`. A missing key is a success.
   */
  stopOnError?: boolean;
}

/**
 * String store addressed by exact key. Batch methods use the adapter batch
 * when present and otherwise fan out with `maxConcurrency`.
 */
export class KeyValueStore {
  /**
   * Adapter that performs store I/O.
   */
  readonly #adapter: KeyValueStoreAdapterV1;

  /**
   * Maximum number of single-key calls in flight for a missing batch method.
   */
  readonly #maxConcurrency: number;

  /**
   * @param options - Store configuration.
   */
  constructor(options: KeyValueStoreOptions) {
    const maxConcurrency = options.maxConcurrency ?? DEFAULT_MAX_CONCURRENCY;
    if (!Number.isInteger(maxConcurrency) || maxConcurrency < 1) {
      throw new Error(
        "`maxConcurrency` must be an integer greater than or equal to 1."
      );
    }
    this.#adapter = options.adapter;
    this.#maxConcurrency = maxConcurrency;
  }

  /**
   * Read one value.
   *
   * @param options - Options for this read.
   * @returns The stored string, or `undefined` when the key is missing or expired.
   */
  get(options: KeyValueStoreGetOptions): Promise<string | undefined> {
    return this.#adapter.get(options);
  }

  /**
   * Replace one value and its TTL.
   *
   * @param options - Options for this write.
   */
  set(options: KeyValueStoreSetOptions): Promise<void> {
    try {
      assertTtlSeconds(options.ttlSeconds);
    } catch (error) {
      return Promise.reject(error);
    }
    return this.#adapter.set(options);
  }

  /**
   * Delete one key.
   *
   * @param options - Options for this delete.
   */
  delete(options: KeyValueStoreDeleteOptions): Promise<void> {
    return this.#adapter.delete(options);
  }

  /**
   * Read every present entry whose key starts with `prefix`.
   *
   * An empty prefix matches every key. Order is not defined.
   *
   * @param options - Options for this scan.
   * @returns Present entries. Expired entries are omitted.
   */
  listPrefix(
    options: KeyValueStoreListPrefixOptions
  ): Promise<KeyValueStoreListedEntry[]> {
    return this.#adapter.listPrefix(options);
  }

  /**
   * Read many values.
   *
   * `stopOnError: true` uses `adapter.getMany` when the adapter implements it,
   * and otherwise reads each key with at most `maxConcurrency` calls in flight.
   * The first failure rejects the call. `stopOnError: false` (the default)
   * reads each key the same way and records a failure on that key instead of
   * rejecting the call. It does not use `adapter.getMany`, because that method
   * rejects the whole batch. Absent and expired keys are omitted in both modes.
   *
   * @param options - Options for this read.
   * @returns Present values when `stopOnError` is `true`. Otherwise one
   * `OkOrError<string>` per key that was present or that failed.
   */
  getMany<StopOnError extends boolean | undefined = undefined>(
    options: KeyValueStoreGetManyOptions & { stopOnError?: StopOnError }
  ): Promise<BatchResult<string, StopOnError>>;
  async getMany(
    options: KeyValueStoreGetManyOptions
  ): Promise<Record<string, string> | Record<string, OkOrError<string>>> {
    const { abortSignal, keys } = options;
    const stopOnError = options.stopOnError ?? false;
    if (keys.length === 0) {
      return createRecord<string>();
    }
    if (stopOnError && this.#adapter.getMany) {
      const values = await this.#adapter.getMany({ abortSignal, keys });
      return recordPresent({ keys, values });
    }
    const results = await mapWithConcurrency({
      abortSignal,
      concurrency: this.#maxConcurrency,
      items: keys,
      run: (key) => this.#getOne({ abortSignal, key, stopOnError }),
    });
    return recordGetResults({ keys, results, stopOnError });
  }

  /**
   * Replace many values. Each entry carries its own TTL.
   *
   * `stopOnError: true` uses `adapter.setMany` when the adapter implements it,
   * and otherwise writes each key with at most `maxConcurrency` calls in
   * flight. The first failure rejects the call. `stopOnError: false` (the
   * default) writes each key the same way and records a failure on that key
   * instead of rejecting the call. It does not use `adapter.setMany`, because
   * that method rejects the whole batch.
   *
   * @param options - Options for this write.
   * @returns Nothing when `stopOnError` is `true`. Otherwise one `OkOrError`
   * per key, with no `value` on success.
   */
  setMany<StopOnError extends boolean | undefined = undefined>(
    options: KeyValueStoreSetManyOptions & { stopOnError?: StopOnError }
  ): Promise<BatchResult<undefined, StopOnError>>;
  setMany(options: KeyValueStoreSetManyOptions): Promise<SettledBatch> {
    const { abortSignal, entries } = options;
    const stopOnError = options.stopOnError ?? false;
    try {
      for (const entry of Object.values(entries)) {
        assertTtlSeconds(entry.ttlSeconds);
      }
    } catch (error) {
      return Promise.reject(error);
    }
    const items = Object.entries(entries);
    return settleEach({
      abortSignal,
      concurrency: this.#maxConcurrency,
      items,
      keyOf: ([key]) => key,
      run: ([key, entry]) =>
        this.#adapter.set({
          abortSignal,
          key,
          ttlSeconds: entry.ttlSeconds,
          value: entry.value,
        }),
      runMany:
        stopOnError && this.#adapter.setMany
          ? () => this.#adapter.setMany?.({ abortSignal, entries })
          : undefined,
      stopOnError,
    });
  }

  /**
   * Delete many keys.
   *
   * `stopOnError: true` uses `adapter.deleteMany` when the adapter implements
   * it, and otherwise deletes each key with at most `maxConcurrency` calls in
   * flight. The first failure rejects the call. `stopOnError: false` (the
   * default) deletes each key the same way and records a failure on that key
   * instead of rejecting the call. It does not use `adapter.deleteMany`,
   * because that method rejects the whole batch. A missing key is a success.
   *
   * @param options - Options for this delete.
   * @returns Nothing when `stopOnError` is `true`. Otherwise one `OkOrError`
   * per key, with no `value` on success.
   */
  deleteMany<StopOnError extends boolean | undefined = undefined>(
    options: KeyValueStoreDeleteManyOptions & { stopOnError?: StopOnError }
  ): Promise<BatchResult<undefined, StopOnError>>;
  deleteMany(options: KeyValueStoreDeleteManyOptions): Promise<SettledBatch> {
    const { abortSignal, keys } = options;
    const stopOnError = options.stopOnError ?? false;
    return settleEach({
      abortSignal,
      concurrency: this.#maxConcurrency,
      items: keys,
      keyOf: (key) => key,
      run: (key) => this.#adapter.delete({ abortSignal, key }),
      runMany:
        stopOnError && this.#adapter.deleteMany
          ? () => this.#adapter.deleteMany?.({ abortSignal, keys })
          : undefined,
      stopOnError,
    });
  }

  async #getOne(options: {
    abortSignal?: AbortSignal;
    key: string;
    stopOnError: boolean;
  }): Promise<Got> {
    const { abortSignal, key, stopOnError } = options;
    try {
      const value = await this.#adapter.get({ abortSignal, key });
      return value === undefined ? { ok: true } : { ok: true, value };
    } catch (error) {
      if (stopOnError) {
        throw error;
      }
      return { error, ok: false };
    }
  }
}

/**
 * One fan-out read, including an absent key.
 */
type Got =
  | {
      /**
       * This key was read.
       */
      ok: true;
      /**
       * The stored string. Omit it when the key is absent.
       */
      value?: string;
    }
  | {
      /**
       * The failure from this key.
       */
      error: unknown;
      /**
       * This key failed.
       */
      ok: false;
    };

// biome-ignore lint/suspicious/noConfusingVoidType: implementation return covers a void success and a per-key record
type SettledBatch = void | Record<string, OkOrError<undefined>>;

async function settleEach<Item>(options: {
  abortSignal?: AbortSignal;
  concurrency: number;
  keyOf: (item: Item) => string;
  items: readonly Item[];
  run: (item: Item) => Promise<void>;
  runMany?: () => Promise<void> | undefined;
  stopOnError: boolean;
}): Promise<SettledBatch> {
  const { abortSignal, concurrency, items, keyOf, run, runMany, stopOnError } =
    options;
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
    const key = keyOf(items[index] as Item);
    record[key] = outcome;
  }
  return record;
}

function recordPresent(options: {
  keys: readonly string[];
  values: Record<string, string>;
}): Record<string, string> {
  const record = createRecord<string>();
  for (const key of options.keys) {
    const value = options.values[key];
    if (value !== undefined) {
      record[key] = value;
    }
  }
  return record;
}

function recordGetResults(options: {
  keys: readonly string[];
  results: readonly Got[];
  stopOnError: boolean;
}): Record<string, string> | Record<string, OkOrError<string>> {
  const { keys, results, stopOnError } = options;
  if (stopOnError) {
    const record = createRecord<string>();
    for (const [index, result] of results.entries()) {
      if (!(result.ok && result.value !== undefined)) {
        continue;
      }
      record[keyAt({ index, keys })] = result.value;
    }
    return record;
  }
  const record = createRecord<OkOrError<string>>();
  for (const [index, result] of results.entries()) {
    if (result.ok && result.value === undefined) {
      continue;
    }
    const key = keyAt({ index, keys });
    if (result.ok) {
      if (result.value === undefined) {
        continue;
      }
      record[key] = { ok: true, value: result.value };
      continue;
    }
    record[key] = { error: result.error, ok: false };
  }
  return record;
}

function keyAt(options: { index: number; keys: readonly string[] }): string {
  const key = options.keys[options.index];
  if (key === undefined) {
    throw new Error(`Missing key at index ${options.index}.`);
  }
  return key;
}
