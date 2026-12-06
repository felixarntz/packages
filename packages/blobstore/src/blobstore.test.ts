import { describe, expect, it, vi } from "vitest";
import {
  Blobstore,
  type BlobstoreStat,
  DEFAULT_MAX_FILE_BYTES,
} from "./blobstore";
import { FileNotFoundError, FileTooLargeError } from "./errors";
import type { BlobstoreAdapterV1 } from "./spec";

const textEncoder = new TextEncoder();

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

function statFor(size: number): BlobstoreStat {
  return { mtime: new Date(0), size };
}

describe("Blobstore", () => {
  it("reads and writes bytes through the adapter", async () => {
    const stored = new Map<string, Uint8Array>();
    const store = new Blobstore({
      adapter: {
        deleteFile: ({ filePath }) => {
          stored.delete(filePath);
          return Promise.resolve();
        },
        readFile: ({ filePath }) => {
          const data = stored.get(filePath);
          if (!data) {
            return Promise.reject(new FileNotFoundError({ filePath }));
          }
          return Promise.resolve(data);
        },
        stat: ({ filePath }) => {
          const data = stored.get(filePath);
          if (!data) {
            return Promise.reject(new FileNotFoundError({ filePath }));
          }
          return Promise.resolve(statFor(data.byteLength));
        },
        writeFile: ({ data, filePath }) => {
          stored.set(filePath, data);
          return Promise.resolve();
        },
      },
    });

    await store.writeFile({ data: textEncoder.encode("hi"), filePath: "a" });
    await expect(store.readFile({ filePath: "a" })).resolves.toEqual(
      textEncoder.encode("hi")
    );
    await expect(store.stat({ filePath: "a" })).resolves.toMatchObject({
      size: 2,
    });
    await store.deleteFile({ filePath: "a" });
    await expect(store.readFile({ filePath: "a" })).rejects.toBeInstanceOf(
      FileNotFoundError
    );
  });

  it("round-trips UTF-8 text and rejects invalid UTF-8", async () => {
    const stored = new Map<string, Uint8Array>();
    const store = new Blobstore({
      adapter: {
        deleteFile: () => Promise.resolve(),
        readFile: ({ filePath }) =>
          Promise.resolve(stored.get(filePath) ?? new Uint8Array()),
        stat: () => Promise.resolve(statFor(0)),
        writeFile: ({ data, filePath }) => {
          stored.set(filePath, data);
          return Promise.resolve();
        },
      },
    });

    await store.writeTextFile({ content: "café", filePath: "note" });
    await expect(store.readTextFile({ filePath: "note" })).resolves.toBe(
      "café"
    );

    stored.set("bad", new Uint8Array([0xff]));
    await expect(store.readTextFile({ filePath: "bad" })).rejects.toThrow(
      TypeError
    );
  });

  it("reports existence only from FileNotFoundError", async () => {
    const failure = new Error("denied");
    const store = new Blobstore({
      adapter: {
        deleteFile: () => Promise.resolve(),
        readFile: () => Promise.resolve(new Uint8Array()),
        stat: ({ filePath }) => {
          if (filePath === "missing") {
            return Promise.reject(new FileNotFoundError({ filePath }));
          }
          if (filePath === "denied") {
            return Promise.reject(failure);
          }
          return Promise.resolve(statFor(1));
        },
        writeFile: () => Promise.resolve(),
      },
    });

    await expect(store.fileExists({ filePath: "present" })).resolves.toBe(true);
    await expect(store.fileExists({ filePath: "missing" })).resolves.toBe(
      false
    );
    await expect(store.fileExists({ filePath: "denied" })).rejects.toBe(
      failure
    );
  });

  it("uses native batch methods when the adapter implements them", async () => {
    const calls = {
      deleteManyFiles: 0,
      readFile: 0,
      readManyFiles: 0,
      writeManyFiles: 0,
    };
    const adapter: BlobstoreAdapterV1 = {
      deleteFile: () => Promise.resolve(),
      deleteManyFiles: () => {
        calls.deleteManyFiles += 1;
        return Promise.resolve();
      },
      readFile: () => {
        calls.readFile += 1;
        return Promise.resolve(new Uint8Array());
      },
      readManyFiles: ({ filePaths }) => {
        calls.readManyFiles += 1;
        return Promise.resolve(
          filePaths.map((filePath) => textEncoder.encode(filePath))
        );
      },
      stat: () => Promise.resolve(statFor(0)),
      writeFile: () => Promise.resolve(),
      writeManyFiles: () => {
        calls.writeManyFiles += 1;
        return Promise.resolve();
      },
    };
    const store = new Blobstore({ adapter });

    await expect(
      store.readManyFiles({ filePaths: ["b", "a"], stopOnError: true })
    ).resolves.toEqual({
      a: textEncoder.encode("a"),
      b: textEncoder.encode("b"),
    });
    await store.writeManyFiles({
      files: { a: textEncoder.encode("x") },
      stopOnError: true,
    });
    await store.deleteManyFiles({ filePaths: ["a"], stopOnError: true });
    await expect(
      store.readManyTextFiles({ filePaths: ["ok"], stopOnError: true })
    ).resolves.toEqual({ ok: "ok" });
    await store.writeManyTextFiles({
      files: { t: "z" },
      stopOnError: true,
    });

    expect(calls).toEqual({
      deleteManyFiles: 1,
      readFile: 0,
      readManyFiles: 2,
      writeManyFiles: 2,
    });
  });

  it("fans out omitted batch methods in order and skips an empty list", async () => {
    const readPaths: string[] = [];
    const written: string[] = [];
    const deleted: string[] = [];
    const store = new Blobstore({
      adapter: {
        deleteFile: ({ filePath }) => {
          deleted.push(filePath);
          if (filePath === "gone") {
            return Promise.reject(new Error("missing"));
          }
          return Promise.resolve();
        },
        readFile: ({ filePath }) => {
          readPaths.push(filePath);
          return Promise.resolve(textEncoder.encode(filePath));
        },
        stat: () => Promise.resolve(statFor(0)),
        writeFile: ({ data, filePath }) => {
          written.push(`${filePath}:${new TextDecoder().decode(data)}`);
          return Promise.resolve();
        },
      },
      maxConcurrency: 2,
    });

    await expect(store.readManyFiles({ filePaths: [] })).resolves.toEqual({});
    await expect(store.writeManyFiles({ files: {} })).resolves.toEqual({});
    await expect(store.deleteManyFiles({ filePaths: [] })).resolves.toEqual({});
    expect(readPaths).toEqual([]);

    await expect(
      store.readManyFiles({ filePaths: ["c", "b", "a"] })
    ).resolves.toEqual({
      a: { ok: true, value: textEncoder.encode("a") },
      b: { ok: true, value: textEncoder.encode("b") },
      c: { ok: true, value: textEncoder.encode("c") },
    });
    await expect(
      store.writeManyTextFiles({
        files: { a: "one", b: "two" },
      })
    ).resolves.toEqual({
      a: { ok: true },
      b: { ok: true },
    });
    await expect(
      store.deleteManyFiles({ filePaths: ["a", "gone"] })
    ).resolves.toEqual({
      a: { ok: true },
      gone: { error: expect.any(Error), ok: false },
    });

    expect(readPaths).toEqual(["c", "b", "a"]);
    expect(written).toEqual(["a:one", "b:two"]);
    expect(deleted).toEqual(["a", "gone"]);
  });

  it("limits fallback concurrency and stops starting work after a rejection", async () => {
    let active = 0;
    let peak = 0;
    const releases: Array<() => void> = [];
    const store = new Blobstore({
      adapter: {
        deleteFile: () => Promise.resolve(),
        readFile: () => {
          active += 1;
          peak = Math.max(peak, active);
          const gate = deferred();
          releases.push(() => {
            active -= 1;
            gate.resolve();
          });
          return gate.promise.then(() => new Uint8Array());
        },
        stat: () => Promise.resolve(statFor(0)),
        writeFile: () => Promise.resolve(),
      },
      maxConcurrency: 2,
    });

    const pending = store.readManyFiles({
      filePaths: ["1", "2", "3", "4"],
      stopOnError: true,
    });
    await vi.waitFor(() => {
      expect(releases).toHaveLength(2);
    });
    expect(peak).toBe(2);
    const releaseNext = (): void => {
      const release = releases.shift();
      if (!release) {
        throw new Error("No in-flight read to release.");
      }
      release();
    };
    releaseNext();
    await vi.waitFor(() => {
      expect(active + releases.length).toBeGreaterThan(0);
      expect(releases).toHaveLength(2);
    });
    expect(peak).toBe(2);
    let settled = false;
    const done = pending.finally(() => {
      settled = true;
    });
    while (!settled) {
      if (releases.length === 0) {
        // biome-ignore lint/performance/noAwaitInLoops: the next in-flight read starts only after a slot is released
        await Promise.resolve();
        continue;
      }
      releaseNext();
      await Promise.resolve();
    }
    await done;

    let calls = 0;
    const failing = new Blobstore({
      adapter: {
        deleteFile: () => Promise.resolve(),
        readFile: () => {
          calls += 1;
          if (calls === 1) {
            return Promise.reject(new Error("fail"));
          }
          return Promise.resolve(new Uint8Array());
        },
        stat: () => Promise.resolve(statFor(0)),
        writeFile: () => Promise.resolve(),
      },
      maxConcurrency: 2,
    });
    await expect(
      failing.readManyFiles({
        filePaths: ["a", "b", "c", "d"],
        stopOnError: true,
      })
    ).rejects.toThrow("fail");
    expect(calls).toBeLessThanOrEqual(2);
  });

  it("does not start fallback reads when abortSignal is already aborted", async () => {
    let calls = 0;
    const controller = new AbortController();
    controller.abort();
    const store = new Blobstore({
      adapter: {
        deleteFile: () => Promise.resolve(),
        readFile: () => {
          calls += 1;
          return Promise.resolve(new Uint8Array());
        },
        stat: () => Promise.resolve(statFor(0)),
        writeFile: () => Promise.resolve(),
      },
    });

    await expect(
      store.readManyFiles({
        abortSignal: controller.signal,
        filePaths: ["a"],
      })
    ).rejects.toBe(controller.signal.reason);
    expect(calls).toBe(0);
  });

  it("rejects a body larger than maxFileBytes and passes the limit to the adapter", async () => {
    const seen: number[] = [];
    const store = new Blobstore({
      adapter: {
        deleteFile: () => Promise.resolve(),
        readFile: ({ maxFileBytes, filePath }) => {
          seen.push(maxFileBytes ?? -1);
          const text = filePath === "e" ? "é" : "abcd";
          return Promise.resolve(textEncoder.encode(text));
        },
        stat: () => Promise.resolve(statFor(0)),
        writeFile: () => Promise.resolve(),
      },
    });

    await expect(
      store.readFile({ filePath: "a", maxFileBytes: 4 })
    ).resolves.toEqual(textEncoder.encode("abcd"));
    await expect(
      store.readFile({ filePath: "a", maxFileBytes: 3 })
    ).rejects.toEqual(
      expect.objectContaining({
        filePath: "a",
        maxFileBytes: 3,
        size: 4,
      })
    );
    await expect(
      store.readFile({ filePath: "a", maxFileBytes: 3 })
    ).rejects.toBeInstanceOf(FileTooLargeError);
    expect(seen).toEqual([4, 3, 3]);

    await expect(
      store.readFile({ filePath: "a", maxFileBytes: -1 })
    ).rejects.toThrow(
      "`maxFileBytes` must be an integer greater than or equal to 0."
    );
    expect(seen).toEqual([4, 3, 3]);

    await expect(
      store.readFile({ filePath: "a", maxFileBytes: 0 })
    ).resolves.toEqual(textEncoder.encode("abcd"));
    expect(seen.at(-1)).toBe(0);

    await expect(
      store.readTextFile({ filePath: "e", maxFileBytes: 1 })
    ).rejects.toBeInstanceOf(FileTooLargeError);

    const seenDefault: number[] = [];
    const defaulted = new Blobstore({
      adapter: {
        deleteFile: () => Promise.resolve(),
        readFile: ({ maxFileBytes = 0 }) => {
          seenDefault.push(maxFileBytes);
          return Promise.resolve(textEncoder.encode("abcd"));
        },
        stat: () => Promise.resolve(statFor(0)),
        writeFile: () => Promise.resolve(),
      },
      maxFileBytes: 2,
    });
    await expect(defaulted.readFile({ filePath: "a" })).rejects.toMatchObject({
      maxFileBytes: 2,
      size: 4,
    });
    await expect(
      defaulted.readFile({ filePath: "a", maxFileBytes: undefined })
    ).rejects.toMatchObject({ maxFileBytes: 2 });
    expect(seenDefault).toEqual([2, 2]);

    const unbounded = new Blobstore({
      adapter: {
        deleteFile: () => Promise.resolve(),
        readFile: () => Promise.resolve(textEncoder.encode("abcd")),
        stat: () => Promise.resolve(statFor(0)),
        writeFile: () => Promise.resolve(),
      },
      maxFileBytes: 0,
    });
    await expect(unbounded.readFile({ filePath: "a" })).resolves.toEqual(
      textEncoder.encode("abcd")
    );
    expect(DEFAULT_MAX_FILE_BYTES).toBe(256 * 1024 * 1024);

    const many = new Blobstore({
      adapter: {
        deleteFile: () => Promise.resolve(),
        readFile: ({ filePath }) => {
          if (filePath === "missing") {
            return Promise.reject(new Error("missing"));
          }
          return Promise.resolve(textEncoder.encode(filePath));
        },
        readManyFiles: ({ maxFileBytes, filePaths }) =>
          Promise.resolve(
            filePaths.map((filePath) => {
              const data = textEncoder.encode(filePath);
              if (
                maxFileBytes !== undefined &&
                data.byteLength > maxFileBytes
              ) {
                return textEncoder.encode("too-big");
              }
              return data;
            })
          ),
        stat: () => Promise.resolve(statFor(0)),
        writeFile: () => Promise.resolve(),
      },
    });
    await expect(
      many.readManyFiles({
        filePaths: ["a", "b"],
        maxFileBytes: 1,
        stopOnError: true,
      })
    ).resolves.toEqual({
      a: textEncoder.encode("a"),
      b: textEncoder.encode("b"),
    });
    await expect(
      many.readManyTextFiles({
        filePaths: ["aa"],
        maxFileBytes: 1,
        stopOnError: true,
      })
    ).rejects.toMatchObject({ filePath: "aa", size: 7 });
    await expect(
      many.readManyFiles({ filePaths: ["a", "missing"] })
    ).resolves.toEqual({
      a: { ok: true, value: textEncoder.encode("a") },
      missing: {
        error: expect.any(Error),
        ok: false,
      },
    });
  });
});
