# @felixarntz/filesystem-node

A `FilesystemAdapterV1` for the local filesystem. It uses `node:fs/promises`.

## Setup

```bash
npm i @felixarntz/filesystem-node
```

## Usage

```ts
import { createFilesystem } from "@felixarntz/filesystem";
import {
  createNodeFilesystem,
  nodeFilesystem,
} from "@felixarntz/filesystem-node";

const filesystem = createFilesystem({ adapter: nodeFilesystem });

const rooted = createFilesystem({
  adapter: createNodeFilesystem({ cwd: "/work" }),
});
```

`cwd` defaults to `process.cwd()`. Relative paths resolve against `cwd`. Absolute paths are used as given.

Symlinks are followed. `stat` and `listDirectory` report the target as `"file"`, `"directory"`, or `"other"`. A broken symlink is missing. `readManyFiles`, `writeManyFiles`, and `deleteManyFiles` are omitted because Node has no native multi-file call for them.
