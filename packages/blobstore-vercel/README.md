# @felixarntz/blobstore-vercel

A `BlobstoreAdapterV1` for Vercel Blob. It uses `@vercel/blob`.

## Setup

```bash
npm i @felixarntz/blobstore-vercel
```

Set `BLOB_READ_WRITE_TOKEN`, or use Vercel OIDC with `BLOB_STORE_ID`. This package does not take a token argument.

## Usage

```ts
import { createBlobstore } from "@felixarntz/blobstore";
import {
  createVercelBlobstore,
  vercelBlobstore,
} from "@felixarntz/blobstore-vercel";

const store = createBlobstore({ adapter: vercelBlobstore });

const publicStore = createBlobstore({
  adapter: createVercelBlobstore({ access: "public" }),
});
```

`access` defaults to `"private"`. A missing object resolves for `deleteFile` and `deleteManyFiles`. `readFile` and `stat` reject with `FileNotFoundError`. `readManyFiles` and `writeManyFiles` are omitted because Vercel Blob has no native multi-read or multi-write. `deleteManyFiles` uses one delete request.
