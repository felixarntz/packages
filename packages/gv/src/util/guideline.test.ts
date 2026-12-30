import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  listGuidelines,
  matchesFileMatcher,
  parseFrontmatter,
  parseGuidelineTitle,
  parseViolationCodes,
} from "./guideline";

describe("guideline utilities", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    await Promise.all(
      tempDirs.splice(0).map((dir) => rm(dir, { force: true, recursive: true }))
    );
  });

  it("parses valid YAML frontmatter and rejects invalid frontmatter", () => {
    expect(
      parseFrontmatter("---\nfileMatcher:\n  - 'src/**/*.ts'\n---\n# Title\n")
    ).toEqual({
      fileMatcher: ["src/**/*.ts"],
    });

    expect(() => parseFrontmatter("# No frontmatter")).toThrow(
      "Guideline file must contain YAML frontmatter."
    );
    expect(() => parseFrontmatter("---\nother: true\n---\n")).toThrow(
      "Guideline frontmatter must contain fileMatcher: string[]."
    );
  });

  it("matches globs while honoring exclusions and excluding test files", () => {
    const fileMatcher = ["src/**/*.ts", "!src/excluded/**"];

    expect(matchesFileMatcher({ file: "src/index.ts", fileMatcher })).toBe(
      true
    );
    expect(
      matchesFileMatcher({ file: "src/excluded/foo.ts", fileMatcher })
    ).toBe(false);
    expect(matchesFileMatcher({ file: "src/index.test.ts", fileMatcher })).toBe(
      false
    );
    expect(
      matchesFileMatcher({ file: "src/index.test-d.ts", fileMatcher })
    ).toBe(false);
    expect(matchesFileMatcher({ file: "src/index.spec.ts", fileMatcher })).toBe(
      false
    );
  });

  it("extracts H1 title and H2 violation codes while ignoring fenced code blocks", () => {
    const source = [
      "---",
      "fileMatcher:",
      "  - 'src/**'",
      "---",
      "```markdown",
      "# Ignored Heading",
      "## IGNORED-1: Inside fence",
      "```",
      "# Real Title ##",
      "## EX-1: First rule",
      "## EX-2: Second rule",
    ].join("\n");

    expect(parseGuidelineTitle({ guidelineFile: "example.md", source })).toBe(
      "Real Title"
    );
    expect([...parseViolationCodes(source)]).toEqual(["EX-1", "EX-2"]);
  });

  it("lists guidelines and skips _TEMPLATE.md", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "gv-guideline-"));
    tempDirs.push(dir);
    await mkdir(path.join(dir, ".agents/guidelines"), { recursive: true });
    await writeFile(
      path.join(dir, ".agents/guidelines/_TEMPLATE.md"),
      "---\nfileMatcher:\n  - 'src/**'\n---\n# Template\n"
    );
    await writeFile(
      path.join(dir, ".agents/guidelines/alpha.md"),
      "---\nfileMatcher:\n  - 'src/**/*.ts'\n---\n# Alpha Rules\n## AL-1: Rule\n"
    );

    const guidelines = await listGuidelines({ projectRoot: dir });
    expect(guidelines).toEqual([
      {
        file: ".agents/guidelines/alpha.md",
        fileMatcher: ["src/**/*.ts"],
        name: "alpha",
        title: "Alpha Rules",
      },
    ]);
  });
});
