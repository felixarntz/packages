# @felixarntz/key-value-store-memory

A `KeyValueStoreAdapterV1` that stores strings in a `Map`.

## Setup

```bash
npm i @felixarntz/key-value-store-memory
```

## Usage

```ts
import { keyValueStore } from "@felixarntz/key-value-store";
import { memoryKeyValueStore } from "@felixarntz/key-value-store-memory";

const store = keyValueStore({ adapter: memoryKeyValueStore });
```

`memoryKeyValueStore` is one shared map. `createMemoryKeyValueStore()` allocates a new map. Pass `storage` to use an existing map. The property cannot be replaced.

Each entry stores `value` and an optional `expiresAt` timestamp in milliseconds. A missing key and an expired entry both resolve as absent, and the expired entry is removed. `getMany`, `setMany`, and `deleteMany` are omitted.
