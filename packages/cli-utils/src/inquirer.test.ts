import { confirm, input, select } from "@inquirer/prompts";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { promptMissingOptions } from "./inquirer";

vi.mock("@inquirer/prompts", () => ({
  confirm: vi.fn(),
  input: vi.fn(),
  select: vi.fn(),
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
    vi.mocked(input).mockResolvedValue("1:1");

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

    expect(input).not.toHaveBeenCalled();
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
      choices: ["jpeg", "png"],
      default: "jpeg",
      message: "Select the output format",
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
      inquireBooleanFlags: true,
      options: [option],
      optionsInput: {},
    });

    expect(confirm).toHaveBeenCalledWith({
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

    expect(input).not.toHaveBeenCalled();
  });
});
