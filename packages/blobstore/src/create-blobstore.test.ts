import { describe, expect, it } from "vitest";
import { Blobstore } from "./blobstore";
import { createBlobstore } from "./create-blobstore";
import type { BlobstoreAdapterV1 } from "./spec";

const adapter: BlobstoreAdapterV1 = {
  deleteFile: () => Promise.resolve(),
  readFile: () => Promise.resolve(new Uint8Array()),
  stat: () => Promise.resolve({ mtime: new Date(0), size: 0 }),
  writeFile: () => Promise.resolve(),
};

describe("createBlobstore", () => {
  it("returns a Blobstore", () => {
    expect(createBlobstore({ adapter })).toBeInstanceOf(Blobstore);
  });

  it("rejects a maxConcurrency below 1", () => {
    expect(() => createBlobstore({ adapter, maxConcurrency: 0 })).toThrow(
      "`maxConcurrency` must be an integer greater than or equal to 1."
    );
  });

  it("rejects a non-integer maxConcurrency", () => {
    expect(() => createBlobstore({ adapter, maxConcurrency: 1.5 })).toThrow(
      "`maxConcurrency` must be an integer greater than or equal to 1."
    );
  });

  it("rejects a negative maxFileBytes", () => {
    expect(() => createBlobstore({ adapter, maxFileBytes: -1 })).toThrow(
      "`maxFileBytes` must be an integer greater than or equal to 0."
    );
  });
});
