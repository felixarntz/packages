import { Blobstore } from "@felixarntz/blobstore";
import { describe, expect, it } from "vitest";

import { createFilesystem } from "./create-filesystem";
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

describe("createFilesystem", () => {
  it("returns a Filesystem", () => {
    const filesystem = createFilesystem({ adapter });

    expect(filesystem).toBeInstanceOf(Filesystem);
    expect(filesystem).toBeInstanceOf(Blobstore);
    expect(filesystem.cwd).toBe("/work");
  });
});
