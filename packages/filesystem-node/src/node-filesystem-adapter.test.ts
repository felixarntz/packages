import { mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  DirectoryNotEmptyError,
  DirectoryNotFoundError,
  FileNotFoundError,
  FileTooLargeError,
  NotADirectoryError,
} from "@felixarntz/filesystem/errors";
import { afterEach, describe, expect, it } from "vitest";
import { createNodeFilesystem, nodeFilesystem } from "./create-node-filesystem";

describe("NodeFilesystemAdapter", () => {
  const roots: string[] = [];

  afterEach(async () => {
    await Promise.all(
      roots.splice(0).map((root) => rm(root, { force: true, recursive: true }))
    );
  });

  async function makeRoot(): Promise<string> {
    const root = await mkdtemp(join(tmpdir(), "filesystem-node-"));
    roots.push(root);
    return root;
  }

  it("resolves relative paths against cwd and leaves absolute paths unchanged", async () => {
    const cwd = await makeRoot();
    const outside = await makeRoot();
    const adapter = createNodeFilesystem({ cwd });
    await adapter.writeFile({
      data: new Uint8Array([1, 2]),
      filePath: "inside.bin",
    });
    await adapter.writeFile({
      data: new Uint8Array([3]),
      filePath: join(outside, "outside.bin"),
    });
    await expect(adapter.readFile({ filePath: "inside.bin" })).resolves.toEqual(
      new Uint8Array([1, 2])
    );
    await expect(
      adapter.readFile({ filePath: join(outside, "outside.bin") })
    ).resolves.toEqual(new Uint8Array([3]));
  });

  it("reports file, directory, and symlink target kinds", async () => {
    const cwd = await makeRoot();
    const adapter = createNodeFilesystem({ cwd });
    await adapter.writeFile({
      data: new Uint8Array([9]),
      filePath: "file.bin",
    });
    await adapter.addDirectory({ directoryPath: "dir" });
    await symlink("file.bin", join(cwd, "link"));
    await symlink("missing", join(cwd, "broken"));
    await expect(adapter.stat({ path: "file.bin" })).resolves.toMatchObject({
      kind: "file",
      size: 1,
    });
    await expect(adapter.stat({ path: "dir" })).resolves.toMatchObject({
      kind: "directory",
    });
    await expect(adapter.stat({ path: "link" })).resolves.toMatchObject({
      kind: "file",
      size: 1,
    });
    await expect(adapter.stat({ path: "broken" })).rejects.toBeInstanceOf(
      FileNotFoundError
    );
  });

  it("rejects a read that is already larger than maxFileBytes", async () => {
    const cwd = await makeRoot();
    const adapter = createNodeFilesystem({ cwd });
    await adapter.writeFile({
      data: new Uint8Array([1, 2, 3, 4]),
      filePath: "big.bin",
    });
    await expect(
      adapter.readFile({ filePath: "big.bin", maxFileBytes: 3 })
    ).rejects.toBeInstanceOf(FileTooLargeError);
    await expect(
      adapter.readFileStream({ filePath: "big.bin", maxFileBytes: 3 })
    ).rejects.toBeInstanceOf(FileTooLargeError);
  });

  it("reads and writes byte streams", async () => {
    const cwd = await makeRoot();
    const adapter = createNodeFilesystem({ cwd });
    await adapter.writeFileStream({
      data: new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array([7, 8]));
          controller.close();
        },
      }),
      filePath: "stream.bin",
    });
    const stream = await adapter.readFileStream({ filePath: "stream.bin" });
    const reader = stream.getReader();
    const first = await reader.read();
    expect(first.done).toBe(false);
    expect(first.value).toEqual(new Uint8Array([7, 8]));
    await reader.cancel();
    await expect(adapter.readFile({ filePath: "stream.bin" })).resolves.toEqual(
      new Uint8Array([7, 8])
    );
  });

  it("rejects deleteFile for a missing path and for a directory", async () => {
    const cwd = await makeRoot();
    const adapter = createNodeFilesystem({ cwd });
    await adapter.addDirectory({ directoryPath: "dir" });
    await expect(
      adapter.deleteFile({ filePath: "missing.bin" })
    ).rejects.toBeInstanceOf(FileNotFoundError);
    await expect(
      adapter.deleteFile({ filePath: "dir" })
    ).rejects.toBeInstanceOf(NotADirectoryError);
    await expect(adapter.stat({ path: "dir" })).resolves.toMatchObject({
      kind: "directory",
    });
  });

  it("creates parent directories and rejects a file path", async () => {
    const cwd = await makeRoot();
    const adapter = createNodeFilesystem({ cwd });
    await adapter.addDirectory({ directoryPath: "nested/dir" });
    await adapter.addDirectory({ directoryPath: "nested/dir" });
    await adapter.writeFile({
      data: new Uint8Array([1]),
      filePath: "occupied",
    });
    await expect(
      adapter.addDirectory({ directoryPath: "occupied" })
    ).rejects.toBeInstanceOf(NotADirectoryError);
    await expect(adapter.stat({ path: "nested/dir" })).resolves.toMatchObject({
      kind: "directory",
    });
  });

  it("removes a directory tree and rejects a file or a missing path", async () => {
    const cwd = await makeRoot();
    const adapter = createNodeFilesystem({ cwd });
    await adapter.addDirectory({ directoryPath: "tree/child" });
    await adapter.writeFile({
      data: new Uint8Array([1]),
      filePath: "tree/child/file.bin",
    });
    await adapter.writeFile({
      data: new Uint8Array([1]),
      filePath: "file.bin",
    });
    await adapter.removeDirectory({ directoryPath: "tree" });
    await expect(adapter.stat({ path: "tree" })).rejects.toBeInstanceOf(
      FileNotFoundError
    );
    await expect(
      adapter.removeDirectory({ directoryPath: "missing" })
    ).rejects.toBeInstanceOf(DirectoryNotFoundError);
    await expect(
      adapter.removeDirectory({ directoryPath: "file.bin" })
    ).rejects.toBeInstanceOf(NotADirectoryError);
    await expect(adapter.readFile({ filePath: "file.bin" })).resolves.toEqual(
      new Uint8Array([1])
    );
  });

  it("lists one level and follows symlinks", async () => {
    const cwd = await makeRoot();
    const adapter = createNodeFilesystem({ cwd });
    await adapter.addDirectory({ directoryPath: "dir/nested" });
    await adapter.writeFile({
      data: new Uint8Array([1]),
      filePath: "dir/file.bin",
    });
    await symlink("file.bin", join(cwd, "dir", "link"));
    await symlink("missing", join(cwd, "dir", "broken"));
    const entries = await adapter.listDirectory({ directoryPath: "dir" });
    expect(entries.map((entry) => entry.name).sort()).toEqual([
      "file.bin",
      "link",
      "nested",
    ]);
    expect(entries.find((entry) => entry.name === "link")).toMatchObject({
      kind: "file",
      path: join("dir", "link"),
    });
    expect(entries.find((entry) => entry.name === "nested")).toMatchObject({
      kind: "directory",
    });
    await expect(
      adapter.listDirectory({ directoryPath: "missing" })
    ).rejects.toBeInstanceOf(DirectoryNotFoundError);
    await expect(
      adapter.listDirectory({ directoryPath: "dir/file.bin" })
    ).rejects.toBeInstanceOf(NotADirectoryError);
  });

  it("renames a file or directory and rejects a non-empty destination", async () => {
    const cwd = await makeRoot();
    const adapter = createNodeFilesystem({ cwd });
    await adapter.writeFile({
      data: new Uint8Array([1]),
      filePath: "old.bin",
    });
    await adapter.writeFile({
      data: new Uint8Array([2]),
      filePath: "existing.bin",
    });
    await adapter.rename({
      newFilePath: "existing.bin",
      oldFilePath: "old.bin",
    });
    await expect(
      adapter.readFile({ filePath: "existing.bin" })
    ).resolves.toEqual(new Uint8Array([1]));
    await adapter.addDirectory({ directoryPath: "source" });
    await adapter.addDirectory({ directoryPath: "dest" });
    await adapter.writeFile({
      data: new Uint8Array([3]),
      filePath: "dest/child.bin",
    });
    await expect(
      adapter.rename({ newFilePath: "dest", oldFilePath: "source" })
    ).rejects.toBeInstanceOf(DirectoryNotEmptyError);
    await adapter.rename({
      newFilePath: "moved",
      oldFilePath: "source",
    });
    await expect(adapter.stat({ path: "moved" })).resolves.toMatchObject({
      kind: "directory",
    });
    await adapter.writeFile({
      data: new Uint8Array([6]),
      filePath: "onto.bin",
    });
    await expect(
      adapter.rename({ newFilePath: "dest", oldFilePath: "onto.bin" })
    ).rejects.toBeInstanceOf(DirectoryNotEmptyError);
    await expect(
      adapter.rename({
        newFilePath: "missing-parent/file.bin",
        oldFilePath: "no-such.bin",
      })
    ).rejects.toBeInstanceOf(FileNotFoundError);
  });

  it("copies a file and rejects a directory operand", async () => {
    const cwd = await makeRoot();
    const adapter = createNodeFilesystem({ cwd });
    await adapter.writeFile({
      data: new Uint8Array([4]),
      filePath: "source.bin",
    });
    await adapter.writeFile({
      data: new Uint8Array([5]),
      filePath: "dest.bin",
    });
    await adapter.copyFile({
      newFilePath: "dest.bin",
      oldFilePath: "source.bin",
    });
    await expect(adapter.readFile({ filePath: "dest.bin" })).resolves.toEqual(
      new Uint8Array([4])
    );
    await adapter.addDirectory({ directoryPath: "dir" });
    await expect(
      adapter.copyFile({ newFilePath: "copy.bin", oldFilePath: "dir" })
    ).rejects.toBeInstanceOf(NotADirectoryError);
    await expect(
      adapter.copyFile({ newFilePath: "dir", oldFilePath: "source.bin" })
    ).rejects.toBeInstanceOf(NotADirectoryError);
    await expect(
      adapter.copyFile({ newFilePath: "copy.bin", oldFilePath: "missing.bin" })
    ).rejects.toBeInstanceOf(FileNotFoundError);
  });

  it("uses process.cwd() for the default adapter", () => {
    expect(nodeFilesystem.cwd).toBe(process.cwd());
  });
});
