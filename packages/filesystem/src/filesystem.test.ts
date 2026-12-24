import { describe, expect, it } from "vitest";

import { filesystem } from "./create-filesystem";
import {
  DirectoryNotEmptyError,
  DirectoryNotFoundError,
  FileTooLargeError,
  NotADirectoryError,
} from "./errors";
import type { FilesystemAdapterV1 } from "./spec";

const textEncoder = new TextEncoder();

function baseAdapter(
  overrides: Partial<FilesystemAdapterV1> = {}
): FilesystemAdapterV1 {
  return {
    addDirectory: () => Promise.resolve(),
    copyFile: () => Promise.resolve(),
    cwd: "/work",
    deleteFile: () => Promise.resolve(),
    listDirectory: () => Promise.resolve([]),
    readFile: () => Promise.resolve(new Uint8Array()),
    removeDirectory: () => Promise.resolve(),
    rename: () => Promise.resolve(),
    stat: () => Promise.resolve({ kind: "file", mtime: new Date(0), size: 0 }),
    writeFile: () => Promise.resolve(),
    ...overrides,
  };
}

describe("Filesystem", () => {
  it("forwards directory, rename, and copy calls", async () => {
    const calls: string[] = [];
    const store = filesystem({
      adapter: baseAdapter({
        addDirectory: ({ directoryPath }) => {
          calls.push(`add:${directoryPath}`);
          return Promise.resolve();
        },
        copyFile: ({ newFilePath, oldFilePath }) => {
          calls.push(`copy:${oldFilePath}>${newFilePath}`);
          return Promise.resolve();
        },
        listDirectory: () =>
          Promise.resolve([
            { kind: "file", name: "a.txt", path: "/work/dir/a.txt" },
            { kind: "directory", name: "nested", path: "/work/dir/nested" },
          ]),
        removeDirectory: ({ directoryPath }) => {
          calls.push(`remove:${directoryPath}`);
          return Promise.resolve();
        },
        rename: ({ newFilePath, oldFilePath }) => {
          calls.push(`rename:${oldFilePath}>${newFilePath}`);
          return Promise.resolve();
        },
      }),
    });

    await store.addDirectory({ directoryPath: "/work/dir/nested" });
    await store.removeDirectory({ directoryPath: "/work/dir" });
    await expect(
      store.listDirectory({ directoryPath: "/work/dir" })
    ).resolves.toEqual([
      { kind: "file", name: "a.txt", path: "/work/dir/a.txt" },
      { kind: "directory", name: "nested", path: "/work/dir/nested" },
    ]);
    await store.rename({
      newFilePath: "/work/other/a.txt",
      oldFilePath: "/work/dir/a.txt",
    });
    await store.copyFile({
      newFilePath: "/work/other/b.txt",
      oldFilePath: "/work/dir/a.txt",
    });

    expect(calls).toEqual([
      "add:/work/dir/nested",
      "remove:/work/dir",
      "rename:/work/dir/a.txt>/work/other/a.txt",
      "copy:/work/dir/a.txt>/work/other/b.txt",
    ]);
  });

  it("returns stat kind for a file and a directory", async () => {
    const store = filesystem({
      adapter: baseAdapter({
        stat: ({ path }) =>
          Promise.resolve({
            kind: path.endsWith("/") ? "directory" : "file",
            mtime: new Date(0),
            size: path.endsWith("/") ? 0 : 4,
          }),
      }),
    });

    await expect(store.stat({ path: "/work/a.txt" })).resolves.toMatchObject({
      kind: "file",
      size: 4,
    });
    await expect(store.stat({ path: "/work/dir/" })).resolves.toMatchObject({
      kind: "directory",
      size: 0,
    });
  });

  it("reads a stream from readFile when the adapter has no stream", async () => {
    let reads = 0;
    const store = filesystem({
      adapter: baseAdapter({
        readFile: () => {
          reads += 1;
          return Promise.resolve(textEncoder.encode("hi"));
        },
      }),
    });

    const stream = await store.readFileStream({ filePath: "a.txt" });
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());

    expect(reads).toBe(1);
    expect(bytes).toEqual(textEncoder.encode("hi"));
  });

  it("uses the adapter read stream when present", async () => {
    let reads = 0;
    const store = filesystem({
      adapter: baseAdapter({
        readFile: () => {
          reads += 1;
          return Promise.resolve(new Uint8Array());
        },
        readFileStream: () =>
          Promise.resolve(
            new ReadableStream({
              start(controller) {
                controller.enqueue(textEncoder.encode("stream"));
                controller.close();
              },
            })
          ),
      }),
    });

    const stream = await store.readFileStream({ filePath: "a.txt" });

    expect(reads).toBe(0);
    expect(new Uint8Array(await new Response(stream).arrayBuffer())).toEqual(
      textEncoder.encode("stream")
    );
  });

  it("writes a stream through writeFile when the adapter has no stream", async () => {
    const written: Uint8Array[] = [];
    const store = filesystem({
      adapter: baseAdapter({
        writeFile: ({ data }) => {
          written.push(data);
          return Promise.resolve();
        },
      }),
    });

    await store.writeFileStream({
      data: new ReadableStream({
        start(controller) {
          controller.enqueue(textEncoder.encode("ab"));
          controller.enqueue(textEncoder.encode("c"));
          controller.close();
        },
      }),
      filePath: "a.txt",
    });

    expect(written).toEqual([textEncoder.encode("abc")]);
  });

  it("uses the adapter write stream when present", async () => {
    let writes = 0;
    let streamed = 0;
    const store = filesystem({
      adapter: baseAdapter({
        writeFile: () => {
          writes += 1;
          return Promise.resolve();
        },
        writeFileStream: () => {
          streamed += 1;
          return Promise.resolve();
        },
      }),
    });

    await store.writeFileStream({
      data: new ReadableStream({
        start(controller) {
          controller.close();
        },
      }),
      filePath: "a.txt",
    });

    expect(writes).toBe(0);
    expect(streamed).toBe(1);
  });

  it("rejects a polyfilled write that exceeds maxFileBytes and cancels and unlocks the stream", async () => {
    let writes = 0;
    let cancelled = false;
    const store = filesystem({
      adapter: baseAdapter({
        writeFile: () => {
          writes += 1;
          return Promise.resolve();
        },
      }),
      maxFileBytes: 2,
    });

    const stream = new ReadableStream<Uint8Array>({
      cancel() {
        cancelled = true;
      },
      start(controller) {
        controller.enqueue(textEncoder.encode("abcd"));
      },
    });

    await expect(
      store.writeFileStream({
        data: stream,
        filePath: "a.txt",
      })
    ).rejects.toBeInstanceOf(FileTooLargeError);
    expect(writes).toBe(0);
    expect(cancelled).toBe(true);
    expect(stream.locked).toBe(false);
  });

  it("aborts a polyfilled writeFileStream while reading and unlocks the stream", async () => {
    let writes = 0;
    let cancelled = false;
    const store = filesystem({
      adapter: baseAdapter({
        writeFile: () => {
          writes += 1;
          return Promise.resolve();
        },
      }),
    });

    const abortController = new AbortController();
    const stream = new ReadableStream<Uint8Array>({
      cancel() {
        cancelled = true;
      },
      pull() {
        return new Promise(() => undefined);
      },
    });

    const pending = store.writeFileStream({
      abortSignal: abortController.signal,
      data: stream,
      filePath: "a.txt",
    });
    abortController.abort(new Error("aborted write"));

    await expect(pending).rejects.toThrow("aborted write");
    expect(writes).toBe(0);
    expect(cancelled).toBe(true);
    expect(stream.locked).toBe(false);
  });

  it("exposes the directory errors", () => {
    expect(
      new DirectoryNotFoundError({ directoryPath: "/work/missing" })
    ).toBeInstanceOf(DirectoryNotFoundError);
    expect(
      new NotADirectoryError({ directoryPath: "/work/a.txt" })
    ).toBeInstanceOf(NotADirectoryError);
    expect(
      new DirectoryNotEmptyError({ directoryPath: "/work/dir" })
    ).toBeInstanceOf(DirectoryNotEmptyError);
  });
});
