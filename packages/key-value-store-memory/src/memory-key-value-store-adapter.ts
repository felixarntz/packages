import type {
  KeyValueStoreAdapterV1,
  KeyValueStoreAdapterV1DeleteOptions,
  KeyValueStoreAdapterV1GetOptions,
  KeyValueStoreAdapterV1ListedEntry,
  KeyValueStoreAdapterV1ListPrefixOptions,
  KeyValueStoreAdapterV1SetOptions,
} from "@felixarntz/key-value-store/spec";

/**
 * One entry stored by `MemoryKeyValueStoreAdapter`.
 */
export interface MemoryKeyValueStoreEntry {
  /**
   * Epoch milliseconds when this entry becomes absent. Omit it for no expiry.
   */
  expiresAt?: number;
  /**
   * Stored string.
   */
  value: string;
}

/**
 * Options for `createMemoryKeyValueStore`.
 */
export interface MemoryKeyValueStoreAdapterOptions {
  /**
   * Map this adapter reads and writes. Omit it to allocate a new map.
   */
  storage?: Map<string, MemoryKeyValueStoreEntry>;
}

/**
 * `KeyValueStoreAdapterV1` backed by a `Map`.
 *
 * `storage` is the live map. A missing key and an expired entry are both
 * absent. Reading or listing an expired entry removes it from the map.
 */
export class MemoryKeyValueStoreAdapter implements KeyValueStoreAdapterV1 {
  /**
   * Live entry map for this adapter. Keys are the stored keys.
   */
  readonly storage: Map<string, MemoryKeyValueStoreEntry>;

  /**
   * @param options - Adapter configuration.
   */
  constructor(options?: MemoryKeyValueStoreAdapterOptions) {
    this.storage = options?.storage ?? new Map();
  }

  /**
   * Delete one key. A missing or expired key resolves.
   *
   * @param options - Options for this delete.
   */
  delete(options: KeyValueStoreAdapterV1DeleteOptions): Promise<void> {
    if (isAborted(options.abortSignal)) {
      return Promise.reject(options.abortSignal.reason);
    }
    this.storage.delete(options.key);
    return Promise.resolve();
  }

  /**
   * Read one value.
   *
   * @param options - Options for this read.
   * @returns The stored string, or `undefined` when the key is missing or expired.
   */
  get(options: KeyValueStoreAdapterV1GetOptions): Promise<string | undefined> {
    if (isAborted(options.abortSignal)) {
      return Promise.reject(options.abortSignal.reason);
    }
    const entry = this.#present(options.key);
    return Promise.resolve(entry?.value);
  }

  /**
   * Read every present entry whose key starts with `prefix`.
   *
   * @param options - Options for this scan.
   * @returns Present entries. Expired entries are removed.
   */
  listPrefix(
    options: KeyValueStoreAdapterV1ListPrefixOptions
  ): Promise<KeyValueStoreAdapterV1ListedEntry[]> {
    if (isAborted(options.abortSignal)) {
      return Promise.reject(options.abortSignal.reason);
    }
    const listed: KeyValueStoreAdapterV1ListedEntry[] = [];
    for (const key of this.storage.keys()) {
      const entry = this.#present(key);
      if (entry && key.startsWith(options.prefix)) {
        listed.push({ key, value: entry.value });
      }
    }
    return Promise.resolve(listed);
  }

  /**
   * Replace one value and its TTL.
   *
   * @param options - Options for this write.
   */
  set(options: KeyValueStoreAdapterV1SetOptions): Promise<void> {
    if (isAborted(options.abortSignal)) {
      return Promise.reject(options.abortSignal.reason);
    }
    const entry: MemoryKeyValueStoreEntry = { value: options.value };
    if (options.ttlSeconds !== undefined) {
      entry.expiresAt = Date.now() + options.ttlSeconds * 1000;
    }
    this.storage.set(options.key, entry);
    return Promise.resolve();
  }

  /**
   * Return the entry when it is present. Remove it when it is expired.
   *
   * @param key - Exact key to read.
   * @returns The stored entry, or `undefined` when it is missing or expired.
   */
  #present(key: string): MemoryKeyValueStoreEntry | undefined {
    const entry = this.storage.get(key);
    if (!entry) {
      return undefined;
    }
    if (entry.expiresAt !== undefined && entry.expiresAt <= Date.now()) {
      this.storage.delete(key);
      return undefined;
    }
    return entry;
  }
}

function isAborted(
  abortSignal: AbortSignal | undefined
): abortSignal is AbortSignal {
  return abortSignal?.aborted === true;
}
