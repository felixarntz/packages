import {
  FileNotFoundError,
  FileTooLargeError,
} from "@felixarntz/blobstore/errors";
import { describe, expect, it } from "vitest";
import {
  createMemoryBlobstore,
  memoryBlobstore,
} from "./create-memory-blobstore";

describe("MemoryBlobstoreAdapter", () => {
  it("stores a copy and returns a different copy", async () => {
    const adapter = createMemoryBlobstore();
    const input = new Uint8Array([1, 2, 3]);
    await adapter.writeFile({ data: input, filePath: "a.bin" });
    const stored = adapter.storage.get("a.bin")?.data;
    const read = await adapter.readFile({ filePath: "a.bin" });
    expect(read).toEqual(input);
    expect(read).not.toBe(input);
    expect(read).not.toBe(stored);
    expect(stored).not.toBe(input);
  });

  it("replaces an existing object and moves mtime forward", async () => {
    const adapter = createMemoryBlobstore();
    await adapter.writeFile({
      data: new Uint8Array([1]),
      filePath: "a.bin",
    });
    const first = adapter.storage.get("a.bin");
    await new Promise((resolve) => {
      setTimeout(resolve, 2);
    });
    await adapter.writeFile({
      data: new Uint8Array([4, 5]),
      filePath: "a.bin",
    });
    const second = adapter.storage.get("a.bin");
    expect(second?.data).toEqual(new Uint8Array([4, 5]));
    expect(second?.mtime.getTime()).toBeGreaterThan(
      first?.mtime.getTime() ?? 0
    );
  });

  it("keeps stored bytes when the input is mutated later", async () => {
    const adapter = createMemoryBlobstore();
    const input = new Uint8Array([1, 2]);
    await adapter.writeFile({ data: input, filePath: "a.bin" });
    input[0] = 9;
    expect(adapter.storage.get("a.bin")?.data).toEqual(new Uint8Array([1, 2]));
  });

  it("rejects a missing read and stat", async () => {
    const adapter = createMemoryBlobstore();
    await expect(
      adapter.readFile({ filePath: "missing" })
    ).rejects.toBeInstanceOf(FileNotFoundError);
    await expect(adapter.stat({ path: "missing" })).rejects.toBeInstanceOf(
      FileNotFoundError
    );
  });

  it("rejects a body larger than maxFileBytes", async () => {
    const adapter = createMemoryBlobstore();
    await adapter.writeFile({
      data: new Uint8Array([1, 2, 3, 4]),
      filePath: "a.bin",
    });
    await expect(
      adapter.readFile({ filePath: "a.bin", maxFileBytes: 3 })
    ).rejects.toBeInstanceOf(FileTooLargeError);
    expect(adapter.storage.has("a.bin")).toBe(true);
  });

  it("returns size and the stored mtime", async () => {
    const adapter = createMemoryBlobstore();
    await adapter.writeFile({
      data: new Uint8Array([1, 2, 3]),
      filePath: "a.bin",
    });
    const entry = adapter.storage.get("a.bin");
    await expect(adapter.stat({ path: "a.bin" })).resolves.toEqual({
      mtime: entry?.mtime,
      size: 3,
    });
  });

  it("deletes a path and resolves when the path is already missing", async () => {
    const adapter = createMemoryBlobstore();
    await adapter.writeFile({
      data: new Uint8Array([1]),
      filePath: "a.bin",
    });
    await adapter.deleteFile({ filePath: "a.bin" });
    expect(adapter.storage.has("a.bin")).toBe(false);
    await expect(
      adapter.deleteFile({ filePath: "a.bin" })
    ).resolves.toBeUndefined();
  });

  it("rejects an aborted write before changing storage", async () => {
    const adapter = createMemoryBlobstore();
    const controller = new AbortController();
    controller.abort();
    await expect(
      adapter.writeFile({
        abortSignal: controller.signal,
        data: new Uint8Array([1]),
        filePath: "a.bin",
      })
    ).rejects.toBe(controller.signal.reason);
    expect(adapter.storage.size).toBe(0);
  });

  it("exposes a map on the shared adapter", () => {
    expect(memoryBlobstore.storage).toBeInstanceOf(Map);
  });

  it("uses the map passed to createMemoryBlobstore", async () => {
    const storage = new Map();
    const adapter = createMemoryBlobstore({ storage });
    expect(adapter.storage).toBe(storage);
    await adapter.writeFile({
      data: new Uint8Array([1]),
      filePath: "a.bin",
    });
    expect(storage.has("a.bin")).toBe(true);
  });
});
