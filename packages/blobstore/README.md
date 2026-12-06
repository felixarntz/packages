# @felixarntz/blobstore

A blob store consumer API and a versioned adapter spec.

## Setup

```bash
npm i @felixarntz/blobstore
```

## Features

- **`createBlobstore()`:** Builds a `Blobstore` around a `BlobstoreAdapterV1`.
- **`Blobstore`:** Reads and writes bytes or UTF-8 text, deletes, stats, and checks existence. Batch methods use the adapter when it implements them, and otherwise run single-path calls with a concurrency limit (`DEFAULT_MAX_CONCURRENCY`, 8).
- **`FileNotFoundError`:** Thrown when a file path is missing. `fileExists` returns `false` only for this error. Import it from `@felixarntz/blobstore/errors`.
- **`maxFileBytes`:** Per-file read limit. The store default is 256 MiB (`DEFAULT_MAX_FILE_BYTES`). Omit it on a read to use that default. Pass `0` for no limit. Text reads count bytes before UTF-8 decoding.
- **`FileTooLargeError`:** Thrown when a read body is larger than the per-file limit. Import it from `@felixarntz/blobstore/errors`.
- **`@felixarntz/blobstore/spec`:** Exports `BlobstoreAdapterV1` and a `V1` type for every adapter input, including `BlobstoreStatV1`.

## Adapter batch methods

`deleteManyFiles`, `readManyFiles`, and `writeManyFiles` are optional. Implement one only when the underlying store supports that batch operation natively. Do not implement a batch method by composing single-path calls, including a loop, `Promise.all`, or a concurrency pool. Omit the method so the consumer can fill the gap.
