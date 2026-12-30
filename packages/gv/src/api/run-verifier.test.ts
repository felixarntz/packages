import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runVerifier } from "./run-verifier";

describe("runVerifier", () => {
  const tempDirs: string[] = [];
  const originalCwd = process.cwd();
  const originalArgv = process.argv;
  const originalExitCode = process.exitCode;

  afterEach(async () => {
    process.chdir(originalCwd);
    process.argv = originalArgv;
    process.exitCode = originalExitCode;
    vi.restoreAllMocks();
    await Promise.all(
      tempDirs.splice(0).map((dir) => rm(dir, { force: true, recursive: true }))
    );
  });

  it("sets exit code 0 when no violations are reported and 2 on violations", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "gv-api-"));
    tempDirs.push(dir);
    await mkdir(path.join(dir, ".agents/guidelines"), { recursive: true });
    await mkdir(path.join(dir, "src"), { recursive: true });
    await writeFile(
      path.join(dir, ".agents/guidelines/sample.md"),
      "---\nfileMatcher:\n  - 'src/**/*.ts'\n---\n# Sample Guideline\n## SM-1: Rule one\n"
    );
    await writeFile(path.join(dir, "src/app.ts"), "export const ok = true;\n");

    process.chdir(dir);
    process.argv = [
      "node",
      path.join(dir, ".agents/verifiers/sample.ts"),
      "--file",
      "src/app.ts",
    ];
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    await runVerifier(({ files }) => {
      expect(files).toEqual(["src/app.ts"]);
    });
    expect(process.exitCode).toBe(0);

    await runVerifier(({ files, reportViolation }) => {
      for (const file of files) {
        reportViolation({ file, violationCode: "SM-1" });
      }
    });
    expect(process.exitCode).toBe(2);
  });

  it("sets exit code 1 when an invalid violation code is reported", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "gv-api-err-"));
    tempDirs.push(dir);
    await mkdir(path.join(dir, ".agents/guidelines"), { recursive: true });
    await mkdir(path.join(dir, "src"), { recursive: true });
    await writeFile(
      path.join(dir, ".agents/guidelines/sample.md"),
      "---\nfileMatcher:\n  - 'src/**/*.ts'\n---\n# Sample Guideline\n## SM-1: Rule one\n"
    );
    await writeFile(path.join(dir, "src/app.ts"), "export const ok = true;\n");

    process.chdir(dir);
    process.argv = [
      "node",
      path.join(dir, ".agents/verifiers/sample.ts"),
      "--file",
      "src/app.ts",
    ];
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    await runVerifier(({ reportViolation }) => {
      reportViolation({ file: "src/app.ts", violationCode: "NOPE-9" });
    });
    expect(process.exitCode).toBe(1);
  });
});
