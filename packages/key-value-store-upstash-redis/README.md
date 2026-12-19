# @felixarntz/key-value-store-upstash-redis

A `KeyValueStoreAdapterV1` for Upstash Redis. It uses `@upstash/redis`.

## Setup

```bash
npm i @felixarntz/key-value-store-upstash-redis
```

Set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`, or `KV_REST_API_URL` and `KV_REST_API_TOKEN`. Alternatively, pass `url` and `token` to `createUpstashRedisKeyValueStore` when those variables have different names.

## Usage

```ts
import { keyValueStore } from "@felixarntz/key-value-store";
import { upstashRedisKeyValueStore } from "@felixarntz/key-value-store-upstash-redis";

const store = keyValueStore({ adapter: upstashRedisKeyValueStore });
```

Values are stored and read as raw strings. `ttlSeconds` uses Redis `EX`. A missing key resolves from `get` as `undefined`, and `delete` resolves when the key is already absent. `getMany` uses `MGET`. `deleteMany` uses one `DEL`. `setMany` is omitted because one Redis write cannot set a different TTL on each key. `listPrefix` scans with `MATCH` and then reads the matching keys with `MGET`.
