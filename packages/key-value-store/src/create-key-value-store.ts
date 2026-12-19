import { KeyValueStore, type KeyValueStoreOptions } from "./key-value-store";

/**
 * Create a `KeyValueStore` around `options.adapter`.
 *
 * @param options - Store configuration.
 * @returns A store that fills batch methods the adapter omits.
 */
export function keyValueStore(options: KeyValueStoreOptions): KeyValueStore {
  return new KeyValueStore(options);
}
