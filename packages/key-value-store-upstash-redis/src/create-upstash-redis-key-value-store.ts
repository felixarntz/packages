import {
  UpstashRedisKeyValueStoreAdapter,
  type UpstashRedisKeyValueStoreAdapterOptions,
} from "./upstash-redis-key-value-store-adapter";

/**
 * Create an Upstash Redis key-value store adapter.
 *
 * @param options - Adapter configuration. Omit it to read the REST URL and
 * token from the environment.
 * @returns An adapter for `keyValueStore`.
 */
export function createUpstashRedisKeyValueStore(
  options?: UpstashRedisKeyValueStoreAdapterOptions
): UpstashRedisKeyValueStoreAdapter {
  return new UpstashRedisKeyValueStoreAdapter(options);
}

/**
 * Shared Upstash Redis key-value store adapter.
 *
 * Credentials come from `UPSTASH_REDIS_REST_URL` and
 * `UPSTASH_REDIS_REST_TOKEN`, with the `KV_REST_API_*` names as fallbacks.
 */
export const upstashRedisKeyValueStore = createUpstashRedisKeyValueStore();
