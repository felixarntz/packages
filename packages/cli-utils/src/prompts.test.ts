import { confirm, select, text } from "@clack/prompts";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { promptMissingOptions } from "./prompts";

vi.mock("@clack/prompts", () => ({
  confirm: vi.fn(),
  isCancel: vi.fn(() => false),
  select: vi.fn(),
  text: vi.fn(),
}));

const aspectRatioOption = {
  alias: "a",
  description: "Aspect ratio to crop to (e.g. 16:9, 4:3)",
  name: "aspectRatio",
  required: true,
};

describe("promptMissingOptions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("stores a prompted hyphenated flag under its camelCase name", async () => {
    vi.mocked(text).mockResolvedValue("1:1");

    const result = await promptMissingOptions({
      options: [aspectRatioOption],
      optionsInput: {},
    });

    expect(result["aspectRatio"]).toBe("1:1");
    expect(result["aspect-ratio"]).toBeUndefined();
  });

  it("keeps a camelCase value already provided by the CLI", async () => {
    const result = await promptMissingOptions({
      options: [aspectRatioOption],
      optionsInput: {
        aspectRatio: "16:9",
      },
    });

    expect(text).not.toHaveBeenCalled();
    expect(result["aspectRatio"]).toBe("16:9");
  });

  it("asks for a choice with the option default", async () => {
    vi.mocked(select).mockResolvedValue("jpeg");

    const result = await promptMissingOptions({
      options: [
        {
          choices: ["jpeg", "png"],
          defaults: "jpeg",
          description: "Output format",
          name: "format",
        },
      ],
      optionsInput: {},
    });

    expect(select).toHaveBeenCalledWith({
      initialValue: "jpeg",
      message: "Select the output format",
      options: [{ value: "jpeg" }, { value: "png" }],
    });
    expect(result["format"]).toBe("jpeg");
  });

  it("skips boolean flags unless they are included", async () => {
    vi.mocked(confirm).mockResolvedValue(true);
    const option = {
      boolean: true,
      description: "Verbose logging",
      name: "verbose",
    };

    await promptMissingOptions({
      options: [option],
      optionsInput: {},
    });
    expect(confirm).not.toHaveBeenCalled();

    const result = await promptMissingOptions({
      options: [option],
      optionsInput: {},
      promptForBooleanFlags: true,
    });

    expect(confirm).toHaveBeenCalledWith({
      initialValue: false,
      message: "Set verbose logging",
    });
    expect(result["verbose"]).toBe(true);
  });

  it("does not prompt for positional arguments", async () => {
    await promptMissingOptions({
      options: [
        {
          description: "Input file",
          name: "input",
          positional: true,
          required: true,
        },
      ],
      optionsInput: {},
    });

    expect(text).not.toHaveBeenCalled();
  });

  it("rejects a pre-supplied empty or whitespace string for a required option", async () => {
    await expect(
      promptMissingOptions({
        options: [aspectRatioOption],
        optionsInput: { aspectRatio: "" },
      })
    ).rejects.toThrow("Missing required option: --aspectRatio");

    await expect(
      promptMissingOptions({
        options: [aspectRatioOption],
        optionsInput: { aspectRatio: "   " },
      })
    ).rejects.toThrow("Missing required option: --aspectRatio");

    expect(text).not.toHaveBeenCalled();
  });

  it("allows a pre-supplied empty string for an optional option", async () => {
    const result = await promptMissingOptions({
      options: [
        {
          description: "Optional note",
          name: "note",
        },
      ],
      optionsInput: { note: "" },
    });

    expect(text).not.toHaveBeenCalled();
    expect(result["note"]).toBe("");
  });
});
