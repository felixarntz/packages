import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handler } from "./hooks-add";

const POST_TOOL_USE_EVENT = "PostToolUse";
const STOP_EVENT = "Stop";

describe("hooks add command", () => {
  const tempDirs: string[] = [];
  const originalCwd = process.cwd();

  afterEach(async () => {
    process.chdir(originalCwd);
    vi.restoreAllMocks();
    await Promise.all(
      tempDirs.splice(0).map((dir) => rm(dir, { force: true, recursive: true }))
    );
  });

  it("creates new hook files, merges into existing ones without clobbering, and is idempotent", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "gv-hooks-"));
    tempDirs.push(dir);
    await writeFile(
      path.join(dir, "package.json"),
      JSON.stringify({ packageManager: "pnpm@11.0.0" })
    );
    await mkdir(path.join(dir, ".claude"), { recursive: true });
    await writeFile(
      path.join(dir, ".claude/settings.json"),
      JSON.stringify(
        {
          hooks: {
            [POST_TOOL_USE_EVENT]: [
              {
                hooks: [{ command: "pnpm fix", type: "command" }],
                matcher: "Write|Edit",
              },
            ],
          },
          otherSetting: true,
        },
        null,
        2
      )
    );
    process.chdir(dir);

    const writeSpy = vi
      .spyOn(process.stdout, "write")
      .mockImplementation(() => true);

    await handler({
      files: [".claude/settings.json", ".codex/hooks.json"],
    });

    const claudeConfig = JSON.parse(
      await readFile(path.join(dir, ".claude/settings.json"), "utf8")
    );
    expect(claudeConfig).toEqual({
      hooks: {
        [POST_TOOL_USE_EVENT]: [
          {
            hooks: [{ command: "pnpm fix", type: "command" }],
            matcher: "Write|Edit",
          },
        ],
        [STOP_EVENT]: [
          {
            hooks: [
              {
                command: "pnpm gv verifiers run --modified",
                statusMessage: "Running guideline verifiers",
                type: "command",
              },
            ],
          },
        ],
      },
      otherSetting: true,
    });

    const codexConfig = JSON.parse(
      await readFile(path.join(dir, ".codex/hooks.json"), "utf8")
    );
    expect(codexConfig).toEqual({
      hooks: {
        [STOP_EVENT]: [
          {
            hooks: [
              {
                command: "pnpm gv verifiers run --modified",
                statusMessage: "Running guideline verifiers",
                type: "command",
              },
            ],
          },
        ],
      },
    });

    writeSpy.mockClear();
    await handler({ files: [".claude/settings.json"] });
    const secondRunOutput = writeSpy.mock.calls
      .map((call) => String(call[0]))
      .join("");
    expect(secondRunOutput).toContain(
      "Skipped .claude/settings.json (hook already exists)"
    );
  });

  it("skips files with an incompatible hooks structure and emits a warning", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "gv-hooks-incompat-"));
    tempDirs.push(dir);
    await writeFile(
      path.join(dir, "incompatible.json"),
      JSON.stringify({ hooks: [] }, null, 2)
    );
    process.chdir(dir);

    const stderrSpy = vi
      .spyOn(process.stderr, "write")
      .mockImplementation(() => true);
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);

    await handler({ files: ["incompatible.json", ".codex/hooks.json"] });

    expect(
      JSON.parse(await readFile(path.join(dir, "incompatible.json"), "utf8"))
    ).toEqual({ hooks: [] });
    expect(
      JSON.parse(await readFile(path.join(dir, ".codex/hooks.json"), "utf8"))
    ).toEqual({
      hooks: {
        [STOP_EVENT]: [
          {
            hooks: [
              {
                command: "npm exec -- gv verifiers run --modified",
                statusMessage: "Running guideline verifiers",
                type: "command",
              },
            ],
          },
        ],
      },
    });
    const stderrText = stderrSpy.mock.calls.map((c) => String(c[0])).join("");
    expect(stderrText).toContain("Skipped incompatible.json");
  });

  it("rejects paths escaping the repository root", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "gv-hooks-bad-"));
    tempDirs.push(dir);
    process.chdir(dir);

    await expect(handler({ files: ["../outside.json"] })).rejects.toThrow(
      'Path "../outside.json" must be relative to the repo root.'
    );
  });
});
