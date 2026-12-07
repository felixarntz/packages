import { Blobstore } from "@felixarntz/blobstore";
import { describe, expect, it } from "vitest";

import { filesystem } from "./create-filesystem";
import { Filesystem } from "./filesystem";
import type { FilesystemAdapterV1 } from "./spec";

const adapter: FilesystemAdapterV1 = {
  addDirectory: () => Promise.resolve(),
  copyFile: () => Promise.resolve(),
  cwd: "/work",
  deleteFile: () => Promise.resolve(),
  listDirectory: () => Promise.resolve([]),
  readFile: () => Promise.resolve(new Uint8Array()),
  removeDirectory: () => Promise.resolve(),
  rename: () => Promise.resolve(),
  stat: () => Promise.resolve({ kind: "file", mtime: new Date(), size: 0 }),
  writeFile: () => Promise.resolve(),
};

describe("filesystem", () => {
  it("returns a Filesystem", () => {
    const store = filesystem({ adapter });

    expect(store).toBeInstanceOf(Filesystem);
    expect(store).toBeInstanceOf(Blobstore);
    expect(store.cwd).toBe("/work");
  });
});
