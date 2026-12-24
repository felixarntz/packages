import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handler } from "./crop";

const { generateTextMock } = vi.hoisted(() => ({
  generateTextMock: vi.fn(),
}));

vi.mock("ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("ai")>();
  return {
    ...actual,
    generateText: (...args: unknown[]) => generateTextMock(...args),
  };
});

const tempDirs: string[] = [];

afterEach(async () => {
  vi.clearAllMocks();
  await Promise.all(
    tempDirs
      .splice(0, tempDirs.length)
      .map((dir) => fs.rm(dir, { force: true, recursive: true }))
  );
});

describe("crop", () => {
  it("clamps an out-of-range horizontal offset to originalWidth - cropWidth", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ai-image-cli-crop-"));
    tempDirs.push(dir);

    const inputPath = path.join(dir, "wide.png");
    const outputBase = path.join(dir, "wide-out");
    await sharp({
      create: {
        background: { alpha: 1, b: 0, g: 128, r: 255 },
        channels: 4,
        height: 100,
        width: 200,
      },
    })
      .png()
      .toFile(inputPath);

    generateTextMock.mockResolvedValue({
      output: { left: 999 },
      providerMetadata: undefined,
      usage: {
        inputTokens: 10,
        outputTokens: 5,
        totalTokens: 15,
      },
    });

    await handler(
      {
        aspectRatio: "1:1",
        model: "google/gemini-3.8-flash",
        output: outputBase,
      },
      inputPath
    );

    const croppedMetadata = await sharp(`${outputBase}.png`).metadata();
    expect(croppedMetadata.width).toBe(100);
    expect(croppedMetadata.height).toBe(100);
  });

  it("clamps an out-of-range vertical offset to originalHeight - cropHeight", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ai-image-cli-crop-"));
    tempDirs.push(dir);

    const inputPath = path.join(dir, "tall.png");
    const outputBase = path.join(dir, "tall-out");
    await sharp({
      create: {
        background: { alpha: 1, b: 255, g: 128, r: 0 },
        channels: 4,
        height: 200,
        width: 100,
      },
    })
      .png()
      .toFile(inputPath);

    generateTextMock.mockResolvedValue({
      output: { top: 999 },
      providerMetadata: undefined,
      usage: {
        inputTokens: 10,
        outputTokens: 5,
        totalTokens: 15,
      },
    });

    await handler(
      {
        aspectRatio: "1:1",
        model: "google/gemini-3.8-flash",
        output: outputBase,
      },
      inputPath
    );

    const croppedMetadata = await sharp(`${outputBase}.png`).metadata();
    expect(croppedMetadata.width).toBe(100);
    expect(croppedMetadata.height).toBe(100);
  });
});
