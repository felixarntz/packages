import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  getApplicableGuidelines,
  listVerifiers,
  selectInputFiles,
} from "./discovery";

describe("discovery utilities", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    await Promise.all(
      tempDirs.splice(0).map((dir) => rm(dir, { force: true, recursive: true }))
    );
  });

  it("validates mutually exclusive selection flags and path boundaries", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "gv-discovery-"));
    tempDirs.push(dir);

    expect(() =>
      selectInputFiles({
        modified: true,
        projectRoot: dir,
        staged: true,
      })
    ).toThrow("Use only one of --paths, --staged, or --modified.");

    expect(() =>
      selectInputFiles({
        projectRoot: dir,
        requireSelection: true,
      })
    ).toThrow("Pass --paths <path> or --staged or --modified.");

    expect(() =>
      selectInputFiles({
        paths: ["../outside.ts"],
        projectRoot: dir,
      })
    ).toThrow('Path "../outside.ts" must be relative to the repo root.');
  });

  it("selects files by --paths, --staged, and --modified in a git repo", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "gv-git-"));
    tempDirs.push(dir);
    execFileSync("git", ["init"], { cwd: dir });
    execFileSync("git", ["config", "user.email", "test@example.com"], {
      cwd: dir,
    });
    execFileSync("git", ["config", "user.name", "Test"], { cwd: dir });

    await mkdir(path.join(dir, "src"), { recursive: true });
    await writeFile(path.join(dir, "src/staged.ts"), "export const a = 1;\n");
    await writeFile(
      path.join(dir, "src/untracked.ts"),
      "export const b = 2;\n"
    );
    execFileSync("git", ["add", "src/staged.ts"], { cwd: dir });

    expect(
      selectInputFiles({ paths: ["src"], projectRoot: dir }).sort()
    ).toEqual(["src/staged.ts", "src/untracked.ts"]);
    expect(selectInputFiles({ projectRoot: dir, staged: true })).toEqual([
      "src/staged.ts",
    ]);
    expect(
      selectInputFiles({ modified: true, projectRoot: dir }).sort()
    ).toEqual(["src/staged.ts", "src/untracked.ts"]);
  });

  it("matches applicable guidelines and validates verifier-to-guideline invariant", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "gv-verifiers-"));
    tempDirs.push(dir);
    await mkdir(path.join(dir, ".agents/guidelines"), { recursive: true });
    await mkdir(path.join(dir, ".agents/verifiers"), { recursive: true });
    await writeFile(
      path.join(dir, ".agents/guidelines/alpha.md"),
      "---\nfileMatcher:\n  - 'src/**/*.ts'\n---\n# Alpha Rules\n## AL-1: Rule\n"
    );
    await writeFile(
      path.join(dir, ".agents/verifiers/alpha.ts"),
      "// verifier\n"
    );

    expect(
      await getApplicableGuidelines({
        files: ["src/a.ts", "README.md"],
        projectRoot: dir,
      })
    ).toEqual([
      {
        files: ["src/a.ts"],
        guidelineFile: ".agents/guidelines/alpha.md",
      },
    ]);

    expect(await listVerifiers({ projectRoot: dir })).toEqual([
      {
        file: ".agents/verifiers/alpha.ts",
        fileMatcher: ["src/**/*.ts"],
        guidelineFile: ".agents/guidelines/alpha.md",
        name: "alpha",
        title: "Alpha Rules",
      },
    ]);

    await writeFile(
      path.join(dir, ".agents/verifiers/orphan.ts"),
      "// orphan\n"
    );
    await expect(listVerifiers({ projectRoot: dir })).rejects.toThrow(
      'Verifier ".agents/verifiers/orphan.ts" has no matching guideline file ".agents/guidelines/orphan.md".'
    );
  });
});
