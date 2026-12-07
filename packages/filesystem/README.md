# @felixarntz/filesystem

A filesystem consumer API and a versioned adapter spec. `filesystem()` returns a store that extends the blobstore class.

## Setup

```bash
npm i @felixarntz/filesystem
```

## Features

- **`filesystem()`:** Builds a `Filesystem` around a `FilesystemAdapterV1`.
- **`Filesystem`:** Exported class. It extends `Blobstore`.
- **Directories:** `listDirectory` lists one level. `addDirectory` creates parents. `removeDirectory` deletes the directory and its entries.
- **`rename` and `copyFile`:** Both take `oldFilePath` and `newFilePath`. `rename` can move a file or directory to another directory. `copyFile` copies one file.
- **Streams:** `readFileStream` and `writeFileStream` use the adapter when it implements them. Otherwise they use `readFile` and `writeFile`.
- **`cwd`:** Working directory from the adapter.
- **Symlinks:** Followed. `stat` and `listDirectory` report the target as `"file"`, `"directory"`, or `"other"`. Reads and writes use the target.
- **`@felixarntz/filesystem/errors`:** `FileNotFoundError`, `FileTooLargeError`, `DirectoryNotFoundError`, `NotADirectoryError`, and `DirectoryNotEmptyError`.
- **`@felixarntz/filesystem/spec`:** `FilesystemAdapterV1` and the `V1` input and stat types.

## Adapter streams and batches

Implement `readFileStream`, `writeFileStream`, `readManyFiles`, `writeManyFiles`, or `deleteManyFiles` only when the store supports that operation natively. Omit the method otherwise. Do not build it from single-path or buffered calls.
