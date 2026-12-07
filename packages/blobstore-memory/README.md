# @felixarntz/blobstore-memory

A `BlobstoreAdapterV1` that stores objects in a `Map`.

## Setup

```bash
npm i @felixarntz/blobstore-memory
```

## Usage

```ts
import { createBlobstore } from "@felixarntz/blobstore";
import { memoryBlobstore } from "@felixarntz/blobstore-memory";

const store = createBlobstore({ adapter: memoryBlobstore });
```

`memoryBlobstore` is one shared map. `createMemoryBlobstore()` allocates a new map. Pass `storage` to use an existing map. The property cannot be replaced. `readManyFiles`, `writeManyFiles`, and `deleteManyFiles` are omitted.
