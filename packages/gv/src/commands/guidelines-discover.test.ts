import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handler } from "./guidelines-discover";

describe("guidelines discover command", () => {
  const tempDirs: string[] = [];
  const originalCwd = process.cwd();

  afterEach(async () => {
    process.chdir(originalCwd);
    vi.restoreAllMocks();
    await Promise.all(
      tempDirs.splice(0).map((dir) => rm(dir, { force: true, recursive: true }))
    );
  });

  it("prints matching guideline files for --paths", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "gv-gl-discover-"));
    tempDirs.push(dir);
    await mkdir(path.join(dir, ".agents/guidelines"), { recursive: true });
    await mkdir(path.join(dir, "src"), { recursive: true });
    await writeFile(
      path.join(dir, ".agents/guidelines/sample.md"),
      "---\nfileMatcher:\n  - 'src/**/*.ts'\n---\n# Sample Rules\n## SM-1: Rule\n"
    );
    await writeFile(path.join(dir, "src/index.ts"), "export const x = 1;\n");
    process.chdir(dir);

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);

    await handler({ paths: ["src/index.ts"] });

    expect(logSpy.mock.calls).toEqual([
      ["Ensure you have read the following guidelines:"],
      ["- `.agents/guidelines/sample.md`"],
    ]);
  });
});
