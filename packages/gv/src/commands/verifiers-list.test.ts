import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handler } from "./verifiers-list";

describe("verifiers list command", () => {
  const tempDirs: string[] = [];
  const originalCwd = process.cwd();

  afterEach(async () => {
    process.chdir(originalCwd);
    vi.restoreAllMocks();
    await Promise.all(
      tempDirs.splice(0).map((dir) => rm(dir, { force: true, recursive: true }))
    );
  });

  it("lists verifiers combined with their guideline metadata in text and JSON", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "gv-vf-list-"));
    tempDirs.push(dir);
    await mkdir(path.join(dir, ".agents/guidelines"), { recursive: true });
    await mkdir(path.join(dir, ".agents/verifiers"), { recursive: true });
    await writeFile(
      path.join(dir, ".agents/guidelines/sample.md"),
      "---\nfileMatcher:\n  - 'src/**/*.ts'\n---\n# Sample Rules\n## SM-1: Rule\n"
    );
    await writeFile(
      path.join(dir, ".agents/verifiers/sample.ts"),
      "export {};\n"
    );
    process.chdir(dir);

    const writeSpy = vi
      .spyOn(process.stdout, "write")
      .mockImplementation(() => true);

    await handler({});
    const textOutput = writeSpy.mock.calls.map((c) => String(c[0])).join("");
    expect(textOutput).toContain("Sample Rules (.agents/verifiers/sample.ts)");
    expect(textOutput).toContain("  Guideline: .agents/guidelines/sample.md");
    expect(textOutput).toContain("  File matchers:\n    - src/**/*.ts");

    writeSpy.mockClear();
    await handler({ json: true });
    const jsonOutput = writeSpy.mock.calls.map((c) => String(c[0])).join("");
    expect(JSON.parse(jsonOutput)).toEqual([
      {
        file: ".agents/verifiers/sample.ts",
        fileMatcher: ["src/**/*.ts"],
        guidelineFile: ".agents/guidelines/sample.md",
        name: "sample",
        title: "Sample Rules",
      },
    ]);
  });
});
