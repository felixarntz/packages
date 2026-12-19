import type {
  KeyValueStoreAdapterV1,
  KeyValueStoreAdapterV1DeleteManyOptions,
  KeyValueStoreAdapterV1DeleteOptions,
  KeyValueStoreAdapterV1GetManyOptions,
  KeyValueStoreAdapterV1GetOptions,
  KeyValueStoreAdapterV1ListedEntry,
  KeyValueStoreAdapterV1ListPrefixOptions,
  KeyValueStoreAdapterV1SetOptions,
} from "@felixarntz/key-value-store/spec";
import { createRecord } from "@felixarntz/record";
import { Redis } from "@upstash/redis";

/**
 * Options for `createUpstashRedisKeyValueStore`.
 */
export interface UpstashRedisKeyValueStoreAdapterOptions {
  /**
   * REST token. Omit it to use `UPSTASH_REDIS_REST_TOKEN`, then
   * `KV_REST_API_TOKEN`.
   */
  token?: string;
  /**
   * REST URL. Omit it to use `UPSTASH_REDIS_REST_URL`, then `KV_REST_API_URL`.
   */
  url?: string;
}

/**
 * `KeyValueStoreAdapterV1` backed by Upstash Redis.
 *
 * The client stores strings without JSON parsing. Each call receives that
 * call's `AbortSignal`. Redis removes an expired key, so a later read treats
 * it as absent.
 */
export class UpstashRedisKeyValueStoreAdapter
  implements KeyValueStoreAdapterV1
{
  /**
   * REST token passed to each Redis client.
   */
  readonly #token: string | undefined;

  /**
   * REST URL passed to each Redis client.
   */
  readonly #url: string | undefined;

  /**
   * @param options - Adapter configuration.
   */
  constructor(options: UpstashRedisKeyValueStoreAdapterOptions = {}) {
    this.#url =
      options.url ??
      process.env["UPSTASH_REDIS_REST_URL"] ??
      process.env["KV_REST_API_URL"];
    this.#token =
      options.token ??
      process.env["UPSTASH_REDIS_REST_TOKEN"] ??
      process.env["KV_REST_API_TOKEN"];
  }

  /**
   * Delete one key. A missing key resolves.
   *
   * @param options - Options for this delete.
   */
  async delete(options: KeyValueStoreAdapterV1DeleteOptions): Promise<void> {
    throwIfAborted(options.abortSignal);
    await this.#redis(options.abortSignal).del(options.key);
  }

  /**
   * Delete every key in one `DEL`. A missing key resolves.
   *
   * @param options - Options for this delete.
   */
  async deleteMany(
    options: KeyValueStoreAdapterV1DeleteManyOptions
  ): Promise<void> {
    if (options.keys.length === 0) {
      return;
    }
    throwIfAborted(options.abortSignal);
    await this.#redis(options.abortSignal).del(...options.keys);
  }

  /**
   * Read one value.
   *
   * @param options - Options for this read.
   * @returns The stored string, or `undefined` when the key is missing.
   */
  async get(
    options: KeyValueStoreAdapterV1GetOptions
  ): Promise<string | undefined> {
    throwIfAborted(options.abortSignal);
    const value = await this.#redis(options.abortSignal).get<string>(
      options.key
    );
    return stringOrAbsent({ key: options.key, value });
  }

  /**
   * Read every key with one `MGET`. Absent keys are omitted.
   *
   * @param options - Options for this read.
   * @returns Present strings, keyed by the requested key.
   */
  async getMany(
    options: KeyValueStoreAdapterV1GetManyOptions
  ): Promise<Record<string, string>> {
    if (options.keys.length === 0) {
      return createRecord();
    }
    throwIfAborted(options.abortSignal);
    const values = await this.#redis(options.abortSignal).mget<string[]>(
      ...options.keys
    );
    const record = createRecord<string>();
    for (const [index, key] of options.keys.entries()) {
      const value = stringOrAbsent({ key, value: values[index] });
      if (value !== undefined) {
        record[key] = value;
      }
    }
    return record;
  }

  /**
   * Read every present string whose key starts with `prefix`.
   *
   * The scan uses a Redis glob. `*`, `?`, `[`, `]`, and `\` in the prefix are
   * escaped so they match literally. An empty prefix matches every key.
   *
   * @param options - Options for this scan.
   * @returns Present entries. Order is the scan order.
   */
  async listPrefix(
    options: KeyValueStoreAdapterV1ListPrefixOptions
  ): Promise<KeyValueStoreAdapterV1ListedEntry[]> {
    throwIfAborted(options.abortSignal);
    const redis = this.#redis(options.abortSignal);
    const keys = await scanKeys({
      abortSignal: options.abortSignal,
      match: `${escapeGlob(options.prefix)}*`,
      redis,
    });
    if (keys.length === 0) {
      return [];
    }
    throwIfAborted(options.abortSignal);
    const values = await redis.mget<string[]>(...keys);
    const listed: KeyValueStoreAdapterV1ListedEntry[] = [];
    for (const [index, key] of keys.entries()) {
      const value = stringOrAbsent({ key, value: values[index] });
      if (value !== undefined) {
        listed.push({ key, value });
      }
    }
    return listed;
  }

  /**
   * Replace one value and its TTL.
   *
   * @param options - Options for this write.
   */
  async set(options: KeyValueStoreAdapterV1SetOptions): Promise<void> {
    throwIfAborted(options.abortSignal);
    const redis = this.#redis(options.abortSignal);
    if (options.ttlSeconds === undefined) {
      await redis.set(options.key, options.value);
      return;
    }
    await redis.set(options.key, options.value, { ex: options.ttlSeconds });
  }

  /**
   * Build a client for one call.
   *
   * Upstash applies `signal` to the client, not to an individual command.
   * A new client carries this call's signal and does not JSON-parse values.
   *
   * @param abortSignal - Signal for this call.
   * @returns A Redis client for this call.
   */
  #redis(abortSignal?: AbortSignal): Redis {
    return new Redis({
      automaticDeserialization: false,
      signal: abortSignal,
      token: this.#token,
      url: this.#url,
    });
  }
}

function throwIfAborted(abortSignal: AbortSignal | undefined): void {
  if (abortSignal?.aborted) {
    throw abortSignal.reason;
  }
}

function stringOrAbsent(options: {
  key: string;
  value: unknown;
}): string | undefined {
  const { key, value } = options;
  if (value === null || value === undefined) {
    return undefined;
  }
  if (typeof value !== "string") {
    throw new Error(`Expected a string at "${key}".`);
  }
  return value;
}

function escapeGlob(prefix: string): string {
  return prefix.replace(/[\\*?[\]]/gu, "\\$&");
}

async function scanKeys(options: {
  abortSignal?: AbortSignal;
  match: string;
  redis: Redis;
}): Promise<string[]> {
  const { abortSignal, match, redis } = options;
  const keys = new Set<string>();
  let cursor = "0";
  do {
    throwIfAborted(abortSignal);
    // biome-ignore lint/performance/noAwaitInLoops: the next cursor is only known after this page returns
    const [next, batch] = await redis.scan(cursor, {
      match,
      type: "string",
    });
    for (const key of batch) {
      keys.add(key);
    }
    cursor = next;
  } while (cursor !== "0");
  return [...keys];
}
