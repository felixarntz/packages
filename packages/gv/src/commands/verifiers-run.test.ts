import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handler } from "./verifiers-run";

describe("verifiers run command", () => {
  const tempDirs: string[] = [];
  const originalCwd = process.cwd();
  const originalExitCode = process.exitCode;

  afterEach(async () => {
    process.chdir(originalCwd);
    process.exitCode = originalExitCode;
    vi.restoreAllMocks();
    await Promise.all(
      tempDirs.splice(0).map((dir) => rm(dir, { force: true, recursive: true }))
    );
  });

  it("executes matching verifiers via node and aggregates exit codes", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "gv-vf-run-"));
    tempDirs.push(dir);
    await mkdir(path.join(dir, ".agents/guidelines"), { recursive: true });
    await mkdir(path.join(dir, ".agents/verifiers"), { recursive: true });
    await mkdir(path.join(dir, "src"), { recursive: true });
    await writeFile(
      path.join(dir, ".agents/verifiers/package.json"),
      JSON.stringify({ private: true, type: "module" })
    );
    await writeFile(
      path.join(dir, ".agents/guidelines/pass.md"),
      "---\nfileMatcher:\n  - 'src/**/*.ts'\n---\n# Pass Rules\n## PS-1: Rule\n"
    );
    await writeFile(
      path.join(dir, ".agents/verifiers/pass.ts"),
      "process.exit(0);\n"
    );
    await writeFile(
      path.join(dir, ".agents/guidelines/fail.md"),
      "---\nfileMatcher:\n  - 'src/**/*.ts'\n---\n# Fail Rules\n## FL-1: Rule\n"
    );
    await writeFile(
      path.join(dir, ".agents/verifiers/fail.ts"),
      "process.exit(2);\n"
    );
    await writeFile(path.join(dir, "src/index.ts"), "export const x = 1;\n");
    process.chdir(dir);

    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    await handler({ paths: ["src/index.ts"] });

    expect(process.exitCode).toBe(2);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("You must fix these violations.")
    );
  });
});
