import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { writeBinaryFile, writeTextFile } from "./fs";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirs
      .splice(0, tempDirs.length)
      .map((dir) => fs.rm(dir, { force: true, recursive: true }))
  );
});

describe("writeTextFile and writeBinaryFile", () => {
  it("fails atomically with 'File already exists' when overwrite is false", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "cli-utils-fs-"));
    tempDirs.push(dir);

    const textPath = path.join(dir, "sample.txt");
    await writeTextFile({
      content: "original",
      filePath: textPath,
      overwrite: false,
    });

    await expect(
      writeTextFile({
        content: "updated",
        filePath: textPath,
        overwrite: false,
      })
    ).rejects.toThrow(`File already exists: ${textPath}`);
    expect(await fs.readFile(textPath, "utf8")).toBe("original");

    await writeTextFile({
      content: "updated",
      filePath: textPath,
      overwrite: true,
    });
    expect(await fs.readFile(textPath, "utf8")).toBe("updated");

    const binPath = path.join(dir, "sample.bin");
    await writeBinaryFile({
      content: Buffer.from([1, 2, 3]),
      filePath: binPath,
      overwrite: false,
    });

    await expect(
      writeBinaryFile({
        content: Buffer.from([4, 5, 6]),
        filePath: binPath,
        overwrite: false,
      })
    ).rejects.toThrow(`File already exists: ${binPath}`);
    expect(await fs.readFile(binPath)).toEqual(Buffer.from([1, 2, 3]));
  });
});
