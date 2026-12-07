import {
  FileNotFoundError,
  FileTooLargeError,
} from "@felixarntz/blobstore/errors";
import { BlobNotFoundError, del, get, head, put } from "@vercel/blob";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createVercelBlobstore,
  vercelBlobstore,
} from "./create-vercel-blobstore";
import { VercelBlobstoreAdapter } from "./vercel-blobstore-adapter";

vi.mock("@vercel/blob", () => {
  class MockBlobNotFoundError extends Error {
    constructor() {
      super("not found");
      this.name = "BlobNotFoundError";
    }
  }
  return {
    // biome-ignore lint/style/useNamingConvention: this is the SDK export name
    BlobNotFoundError: MockBlobNotFoundError,
    del: vi.fn(),
    get: vi.fn(),
    head: vi.fn(),
    put: vi.fn(),
  };
});

const textEncoder = new TextEncoder();

function streamOf(bytes: Uint8Array): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
}

describe("VercelBlobstoreAdapter", () => {
  beforeEach(() => {
    vi.mocked(get).mockReset();
    vi.mocked(put).mockReset();
    vi.mocked(head).mockReset();
    vi.mocked(del).mockReset();
  });

  it("exports a private adapter and a factory", () => {
    expect(vercelBlobstore).toBeInstanceOf(VercelBlobstoreAdapter);
    expect(createVercelBlobstore()).toBeInstanceOf(VercelBlobstoreAdapter);
    expect(createVercelBlobstore()).not.toBe(vercelBlobstore);
  });

  it("defaults access to private", async () => {
    vi.mocked(get).mockResolvedValue(null);
    vi.mocked(put).mockResolvedValue({} as never);
    const adapter = createVercelBlobstore();

    await expect(adapter.readFile({ filePath: "a" })).rejects.toBeInstanceOf(
      FileNotFoundError
    );
    await adapter.writeFile({ data: textEncoder.encode("a"), filePath: "a" });
    await createVercelBlobstore({}).writeFile({
      data: textEncoder.encode("b"),
      filePath: "b",
    });

    expect(get).toHaveBeenCalledWith("a", {
      abortSignal: undefined,
      access: "private",
    });
    expect(put).toHaveBeenNthCalledWith(1, "a", expect.any(Blob), {
      abortSignal: undefined,
      access: "private",
      allowOverwrite: true,
    });
    expect(put).toHaveBeenNthCalledWith(2, "b", expect.any(Blob), {
      abortSignal: undefined,
      access: "private",
      allowOverwrite: true,
    });
  });

  it("sends public access when asked", async () => {
    vi.mocked(get).mockResolvedValue({
      blob: { size: 2 },
      statusCode: 200,
      stream: streamOf(textEncoder.encode("hi")),
    } as never);
    const adapter = createVercelBlobstore({ access: "public" });

    await expect(adapter.readFile({ filePath: "a" })).resolves.toEqual(
      textEncoder.encode("hi")
    );
    expect(get).toHaveBeenCalledWith("a", {
      abortSignal: undefined,
      access: "public",
    });
  });

  it("rejects a body larger than maxFileBytes without reading it", async () => {
    const stream = streamOf(textEncoder.encode("too-big!"));
    const getReader = vi.spyOn(stream, "getReader");
    vi.mocked(get).mockResolvedValue({
      blob: { size: 8 },
      statusCode: 200,
      stream,
    } as never);

    await expect(
      createVercelBlobstore().readFile({ filePath: "a", maxFileBytes: 4 })
    ).rejects.toBeInstanceOf(FileTooLargeError);
    expect(getReader).not.toHaveBeenCalled();
  });

  it("maps a missing head to FileNotFoundError and copies metadata", async () => {
    const uploadedAt = new Date("2026-01-01T00:00:00.000Z");
    vi.mocked(head)
      .mockRejectedValueOnce(new BlobNotFoundError())
      .mockResolvedValueOnce({
        cacheControl: "max-age=60",
        contentDisposition: "inline",
        contentType: "text/plain",
        etag: "abc",
        size: 3,
        uploadedAt,
      } as never);
    const adapter = createVercelBlobstore();

    await expect(adapter.stat({ path: "missing" })).rejects.toBeInstanceOf(
      FileNotFoundError
    );
    await expect(adapter.stat({ path: "a" })).resolves.toEqual({
      cacheControl: "max-age=60",
      contentDisposition: "inline",
      contentType: "text/plain",
      etag: "abc",
      mtime: uploadedAt,
      size: 3,
    });
  });

  it("resolves delete when the object is already missing", async () => {
    vi.mocked(del).mockRejectedValueOnce(new BlobNotFoundError());
    await expect(
      createVercelBlobstore().deleteFile({ filePath: "gone" })
    ).resolves.toBeUndefined();
    expect(del).toHaveBeenCalledWith("gone", { abortSignal: undefined });
  });

  it("deletes many paths in one call and skips an empty list", async () => {
    vi.mocked(del).mockResolvedValue(undefined);
    const adapter = createVercelBlobstore();

    await adapter.deleteManyFiles({ filePaths: [] });
    expect(del).not.toHaveBeenCalled();

    await adapter.deleteManyFiles({ filePaths: ["a", "b"] });
    expect(del).toHaveBeenCalledTimes(1);
    expect(del).toHaveBeenCalledWith(["a", "b"], { abortSignal: undefined });
    expect(adapter).not.toHaveProperty("readManyFiles");
    expect(adapter).not.toHaveProperty("writeManyFiles");
  });
});
