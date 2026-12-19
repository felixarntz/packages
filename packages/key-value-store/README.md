# @felixarntz/key-value-store

A key-value store consumer API and a versioned adapter spec.

## Setup

```bash
npm i @felixarntz/key-value-store
```

## Features

- **`keyValueStore()`:** Builds a `KeyValueStore` around a `KeyValueStoreAdapterV1`. Values are strings. A missing key resolves from `get` as `undefined`, and `delete` resolves when the key is already absent. An expired entry is absent.
- **`ttlSeconds`:** Optional positive integer on `set`, and on each `setMany` entry. Omit it to store the value with no expiry. The count is whole seconds.
- **`listPrefix`:** Returns every entry whose key starts with the prefix string. An empty prefix lists every key. `"user/"` matches `"user/1"` and does not match `"user"` or `"user-settings"`. Order is not defined. There is no page cursor.
- **Batch methods:** `getMany`, `setMany`, and `deleteMany` use the adapter when it implements them and `stopOnError` is `true`. Otherwise they run single-key calls with a concurrency limit (`DEFAULT_MAX_CONCURRENCY`, 8). `stopOnError: false` is the default and records a failure on that key. `getMany` omits absent keys in both modes.
- **`@felixarntz/key-value-store/spec`:** Exports `KeyValueStoreAdapterV1` and a `V1` type for every adapter input.

## Adapter batch methods

`getMany`, `setMany`, and `deleteMany` are optional. Implement one only when the underlying store supports that batch operation natively. Do not implement a batch method by composing single-key calls, including a loop, `Promise.all`, or a concurrency pool. Omit the method so the consumer can fill the gap. `listPrefix` is required.
