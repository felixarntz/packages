import {
  MemoryKeyValueStoreAdapter,
  type MemoryKeyValueStoreAdapterOptions,
} from "./memory-key-value-store-adapter";

/**
 * Create an in-memory key-value store adapter.
 *
 * @param options - Adapter configuration.
 * @returns An adapter for `keyValueStore`.
 */
export function createMemoryKeyValueStore(
  options?: MemoryKeyValueStoreAdapterOptions
): MemoryKeyValueStoreAdapter {
  return new MemoryKeyValueStoreAdapter(options);
}

/**
 * Shared in-memory key-value store adapter.
 */
export const memoryKeyValueStore = createMemoryKeyValueStore();
