import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parseAndValidateFileOptions, parseFileOptions } from "./file-options";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirs
      .splice(0, tempDirs.length)
      .map((dir) => fs.rm(dir, { force: true, recursive: true }))
  );
});

describe("parseFileOptions", () => {
  it("removes the *File key from the returned copy without mutating optionsInput", async () => {
    const dir = await fs.mkdtemp(
      path.join(os.tmpdir(), "cli-utils-file-options-")
    );
    tempDirs.push(dir);

    const promptFile = path.join(dir, "prompt.txt");
    await fs.writeFile(promptFile, "hello from file", "utf8");

    const optionsInput = { promptFile };
    const result = await parseFileOptions({
      fileOptionNames: ["prompt"],
      optionsInput,
    });

    expect(result).toEqual({ prompt: "hello from file" });
    expect(optionsInput).toEqual({ promptFile });
  });
});

describe("parseAndValidateFileOptions", () => {
  it("rejects an empty or whitespace string for a required option", async () => {
    await expect(
      parseAndValidateFileOptions({
        fileOptionNames: [],
        options: [
          {
            description: "Prompt text",
            name: "prompt",
            required: true,
          },
        ],
        optionsInput: { prompt: "   " },
      })
    ).rejects.toThrow("Missing required option: --prompt");
  });
});
