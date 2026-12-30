import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { text } from "@clack/prompts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type CliCommand,
  type CommandFlags,
  getArgs,
  getOpt,
  getVariadicArgs,
  type HandlerArgs,
  runCli,
  withCommandOptions,
} from "./options";

vi.mock("@clack/prompts", () => ({
  confirm: vi.fn(),
  isCancel: vi.fn(() => false),
  select: vi.fn(),
  text: vi.fn(),
}));

const promptOption = {
  description: "Prompt to send to the model",
  name: "prompt",
  required: true,
};

const outputOption = {
  defaults: "output",
  description: "Output filename prefix",
  name: "output",
};

const runCommand = (opts: {
  command: CliCommand;
  flags: CommandFlags;
  positional?: string[];
}) =>
  opts.command.handler.call(
    { process },
    opts.flags,
    ...(opts.positional ?? [])
  );

const baseCommand = {
  description: "Edits an image",
  name: "edit",
  options: [
    {
      description: "Input image",
      name: "input",
      positional: true,
      required: true,
    },
    promptOption,
    outputOption,
  ],
} satisfies Omit<CliCommand, "handler">;

describe("handler argument helpers", () => {
  it("reads the flags object and the positional arguments", () => {
    const handlerArgs: HandlerArgs = [{ format: "png" }, "image.png"];

    expect(getOpt(handlerArgs)).toEqual({ format: "png" });
    expect(getArgs(handlerArgs)).toEqual(["image.png"]);
  });

  it("reads a variadic positional argument by its index", () => {
    const handlerArgs: HandlerArgs = [{}, ["a.png", "b.png"]];

    expect(
      getVariadicArgs({
        handlerArgs,
        index: 0,
      })
    ).toEqual(["a.png", "b.png"]);
  });

  it("reads separate variadic positional arguments", () => {
    const handlerArgs: HandlerArgs = [{}, "a.png", "b.png"];

    expect(
      getVariadicArgs({
        handlerArgs,
        index: 0,
      })
    ).toEqual(["a.png", "b.png"]);
  });
});

describe("withCommandOptions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("throws when a required flag is missing and prompting is off", async () => {
    const wrapped = withCommandOptions({
      command: {
        ...baseCommand,
        handler: () => undefined,
      },
    });

    await expect(
      runCommand({
        command: wrapped,
        flags: {},
        positional: ["image.png"],
      })
    ).rejects.toThrow("Missing required option: --prompt");
  });

  it("fills defaults without prompting", async () => {
    const seen: CommandFlags[] = [];
    const wrapped = withCommandOptions({
      command: {
        ...baseCommand,
        handler: (flags) => {
          seen.push(flags);
        },
      },
    });

    await runCommand({
      command: wrapped,
      flags: { prompt: "make it square" },
      positional: ["image.png"],
    });

    expect(text).not.toHaveBeenCalled();
    expect(seen[0]).toMatchObject({
      output: "output",
      prompt: "make it square",
    });
  });

  it("prompts for missing declared flags and not for a file-backed flag", async () => {
    vi.mocked(text).mockResolvedValue("from the prompt");
    const seen: CommandFlags[] = [];
    const wrapped = withCommandOptions({
      command: {
        ...baseCommand,
        handler: (flags) => {
          seen.push(flags);
        },
      },
      fileOptionNames: ["prompt"],
      promptForMissing: true,
    });

    expect(wrapped.options.map((option) => option.name)).toEqual([
      "input",
      "prompt",
      "promptFile",
      "output",
    ]);

    await runCommand({
      command: wrapped,
      flags: {},
      positional: ["image.png"],
    });

    expect(text).toHaveBeenCalledTimes(2);
    expect(vi.mocked(text).mock.calls.map((call) => call[0]?.message)).toEqual([
      "Enter the prompt to send to the model",
      "Enter the output filename prefix",
    ]);
    expect(vi.mocked(text).mock.calls[1]?.[0]).toMatchObject({
      defaultValue: "output",
      initialValue: "output",
    });
    expect(seen[0]).toMatchObject({
      output: "from the prompt",
      prompt: "from the prompt",
    });
  });

  it("uses a file as the flag value when the flag itself was omitted", async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "cli-utils-"));
    const filePath = path.join(directory, "prompt.txt");
    await writeFile(filePath, "from the file");
    const seen: CommandFlags[] = [];
    const wrapped = withCommandOptions({
      command: {
        ...baseCommand,
        handler: (flags) => {
          seen.push(flags);
        },
      },
      fileOptionNames: ["prompt"],
      promptForMissing: true,
    });

    await runCommand({
      command: wrapped,
      flags: { promptFile: filePath },
      positional: ["image.png"],
    });

    expect(vi.mocked(text).mock.calls.map((call) => call[0]?.message)).toEqual([
      "Enter the output filename prefix",
    ]);
    expect(seen[0]).toMatchObject({ prompt: "from the file" });
  });

  it("keeps an explicit flag value when a file is also passed", async () => {
    const seen: CommandFlags[] = [];
    const wrapped = withCommandOptions({
      command: {
        ...baseCommand,
        handler: (flags) => {
          seen.push(flags);
        },
      },
      fileOptionNames: ["prompt"],
      promptForMissing: true,
    });

    await runCommand({
      command: wrapped,
      flags: { prompt: "typed", promptFile: "/missing/prompt.txt" },
      positional: ["image.png"],
    });

    expect(seen[0]).toMatchObject({ prompt: "typed" });
  });
});

describe("runCli", () => {
  const previousArgv = process.argv;
  const previousExitCode = process.exitCode;

  afterEach(() => {
    process.argv = previousArgv;
    process.exitCode = previousExitCode;
  });

  it("parses kebab-case flags, short aliases, and command aliases", async () => {
    const seen: unknown[] = [];
    process.argv = ["node", "wp-plugins", "tested", "-v", "6.9", "plugin"];

    await runCli({
      commands: [
        {
          aliases: ["tested"],
          description: "Bumps the tested version",
          handler: (...handlerArgs: HandlerArgs) => {
            seen.push({
              args: getArgs(handlerArgs),
              flags: getOpt(handlerArgs),
            });
          },
          name: "bump-tested-wp",
          options: [
            {
              description: "Plugin path",
              name: "path",
              positional: true,
            },
            {
              alias: "v",
              description: "Version",
              name: "version",
              required: true,
            },
          ],
        },
      ],
      description: "Plugin tools",
      name: "wp-plugins",
    });

    expect(seen).toEqual([
      {
        args: ["plugin"],
        flags: { version: "6.9" },
      },
    ]);
  });

  it("rejects a command that declares more than one positional", async () => {
    await expect(
      runCli({
        commands: [
          {
            description: "Two inputs",
            handler: () => undefined,
            name: "two",
            options: [
              {
                description: "First",
                name: "first",
                positional: true,
              },
              {
                description: "Second",
                name: "second",
                positional: true,
              },
            ],
          },
        ],
        description: "Demo",
        name: "demo",
      })
    ).rejects.toThrow(
      'Command "two" defines more than one positional argument'
    );
  });

  it("logs a thrown command error and sets the exit code", async () => {
    process.argv = ["node", "demo", "fail"];
    process.exitCode = undefined;

    await runCli({
      commands: [
        {
          description: "Fails",
          handler: () => {
            throw new Error("boom");
          },
          name: "fail",
          options: [],
        },
      ],
      description: "Demo",
      name: "demo",
    });

    expect(process.exitCode).toBe(1);
  });

  it("dispatches nested command groups and group aliases", async () => {
    const seen: unknown[] = [];
    process.argv = ["node", "gv", "g", "discover", "--modified"];

    await runCli({
      commands: [
        {
          aliases: ["g"],
          commands: [
            {
              description: "Discovers guidelines",
              handler: (...handlerArgs: HandlerArgs) => {
                seen.push(getOpt(handlerArgs));
              },
              name: "discover",
              options: [
                {
                  boolean: true,
                  description: "Check modified files",
                  name: "modified",
                },
              ],
            },
          ],
          description: "Manage guidelines",
          name: "guidelines",
        },
      ],
      description: "Guidelines and verifiers",
      name: "gv",
    });

    expect(seen).toEqual([{ modified: true }]);
  });

  it("parses repeatable variadic parsed and enum flags", async () => {
    const seen: unknown[] = [];
    process.argv = [
      "node",
      "gv",
      "discover",
      "--paths",
      "src/a.ts",
      "--paths",
      "src/b.ts",
      "--format",
      "json",
      "--format",
      "text",
    ];

    await runCli({
      commands: [
        {
          description: "Discovers guidelines",
          handler: (...handlerArgs: HandlerArgs) => {
            seen.push(getOpt(handlerArgs));
          },
          name: "discover",
          options: [
            {
              description: "Paths to inspect",
              name: "paths",
              variadic: true,
            },
            {
              choices: ["json", "text"],
              description: "Output formats",
              name: "format",
              variadic: true,
            },
          ],
        },
      ],
      description: "Guidelines and verifiers",
      name: "gv",
    });

    expect(seen).toEqual([
      {
        format: ["json", "text"],
        paths: ["src/a.ts", "src/b.ts"],
      },
    ]);
  });

  it("rejects an empty command group", async () => {
    await expect(
      runCli({
        commands: [
          {
            commands: [],
            description: "Empty group",
            name: "empty",
          },
        ],
        description: "Demo",
        name: "demo",
      })
    ).rejects.toThrow('Command group "empty" must define at least one command');
  });

  it("rejects a flag that is both boolean and variadic", async () => {
    await expect(
      runCli({
        commands: [
          {
            description: "Invalid flag",
            handler: () => undefined,
            name: "invalid",
            options: [
              {
                boolean: true,
                description: "Bad flag",
                name: "bad",
                variadic: true,
              },
            ],
          },
        ],
        description: "Demo",
        name: "demo",
      })
    ).rejects.toThrow('Flag "--bad" cannot be both boolean and variadic');
  });

  it("validates required variadic flags and applies defaults via withCommandOptions", async () => {
    const seen: CommandFlags[] = [];
    const wrappedRequired = withCommandOptions({
      command: {
        description: "Requires paths",
        handler: () => undefined,
        name: "check",
        options: [
          {
            description: "Paths",
            name: "paths",
            required: true,
            variadic: true,
          },
        ],
      },
    });

    await expect(
      runCommand({
        command: wrappedRequired,
        flags: { paths: [] },
      })
    ).rejects.toThrow("Missing required option: --paths");

    const wrappedDefault = withCommandOptions({
      command: {
        description: "Default paths",
        handler: (flags) => {
          seen.push(flags);
        },
        name: "check",
        options: [
          {
            defaults: "src",
            description: "Paths",
            name: "paths",
            variadic: true,
          },
        ],
      },
    });

    await runCommand({
      command: wrappedDefault,
      flags: { paths: [] },
    });

    expect(seen).toEqual([{ paths: ["src"] }]);
  });
});
