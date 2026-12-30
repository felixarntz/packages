import { globSync } from "node:fs";
import { basename, matchesGlob } from "node:path";
import { parse as parseYaml } from "yaml";
import { readTextFile } from "./file";
import { GUIDELINES_DIR, getProjectRoot, TEMPLATE_FILE } from "./project-root";

export interface GuidelineFrontmatter {
  fileMatcher: string[];
}

export interface GuidelineInfo {
  file: string;
  fileMatcher: string[];
  name: string;
  title: string;
}

/*
 * Guidelines and verifiers target production code and other source files.
 * Test files are always excluded from matching, regardless of a guideline's
 * `fileMatcher` frontmatter, so they never trigger a guideline or get passed
 * to a verifier.
 */
const TEST_FILE_EXCLUSIONS = [
  "**/*.test.{ts,tsx,mts,cts,js,jsx,mjs,cjs}",
  "**/*.test-d.{ts,tsx,mts,cts}",
  "**/*.spec.{ts,tsx,mts,cts,js,jsx,mjs,cjs}",
];

const FRONTMATTER_REGEX =
  /^\uFEFF?---[ \t]*\r?\n(?<frontmatter>[\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/u;
const OPENING_FENCE_REGEX = /^ {0,3}(?<fence>`{3,}|~{3,})/u;
const CLOSING_FENCE_REGEX = /^ {0,3}(?<fence>`+|~+)[ \t]*$/u;
const H1_HEADING_REGEX = /^ {0,3}#[ \t]+(?<title>.+?)\s*$/u;
const TRAILING_HASHES_REGEX = /[ \t]+#+$/u;
const H2_VIOLATION_CODE_REGEX = /^ {0,3}##[ \t]+(?<code>[^:\s]+)/u;
const LINE_SPLIT_REGEX = /\r\n?|\n/u;

export const parseFrontmatter = (source: string): GuidelineFrontmatter => {
  const frontmatter = source.match(FRONTMATTER_REGEX)?.groups?.["frontmatter"];
  if (frontmatter === undefined) {
    throw new Error("Guideline file must contain YAML frontmatter.");
  }

  const parsed: unknown = parseYaml(frontmatter);
  if (
    parsed === null ||
    typeof parsed !== "object" ||
    !("fileMatcher" in parsed) ||
    !Array.isArray(parsed.fileMatcher) ||
    !parsed.fileMatcher.every((pattern) => typeof pattern === "string")
  ) {
    throw new Error(
      "Guideline frontmatter must contain fileMatcher: string[]."
    );
  }

  return { fileMatcher: parsed.fileMatcher };
};

export const matchesFileMatcher = (opts: {
  file: string;
  fileMatcher: string[];
}): boolean => {
  const { file, fileMatcher } = opts;
  return (
    !TEST_FILE_EXCLUSIONS.some((pattern) => matchesGlob(file, pattern)) &&
    fileMatcher.some(
      (pattern) => !pattern.startsWith("!") && matchesGlob(file, pattern)
    ) &&
    !fileMatcher.some(
      (pattern) =>
        pattern.startsWith("!") && matchesGlob(file, pattern.slice(1))
    )
  );
};

const getNonFencedLines = (source: string): string[] => {
  const lines: string[] = [];
  let fence: string | undefined;

  for (const line of source.split(LINE_SPLIT_REGEX)) {
    if (fence !== undefined) {
      const closingFence = line.match(CLOSING_FENCE_REGEX)?.groups?.["fence"];
      if (
        closingFence !== undefined &&
        closingFence[0] === fence[0] &&
        closingFence.length >= fence.length
      ) {
        fence = undefined;
      }
      continue;
    }

    const openingFence = line.match(OPENING_FENCE_REGEX)?.groups?.["fence"];
    if (openingFence !== undefined) {
      fence = openingFence;
      continue;
    }

    lines.push(line);
  }

  return lines;
};

export const parseGuidelineTitle = (opts: {
  guidelineFile: string;
  source: string;
}): string => {
  for (const line of getNonFencedLines(opts.source)) {
    const title = line.match(H1_HEADING_REGEX)?.groups?.["title"];
    if (title !== undefined) {
      return title.replace(TRAILING_HASHES_REGEX, "").trim();
    }
  }

  throw new Error(
    `No H1 heading found in guideline file "${basename(opts.guidelineFile)}".`
  );
};

export const parseViolationCodes = (source: string): Set<string> => {
  const codes = new Set<string>();
  for (const line of getNonFencedLines(source)) {
    const code = line.match(H2_VIOLATION_CODE_REGEX)?.groups?.["code"];
    if (code !== undefined) {
      codes.add(code);
    }
  }
  return codes;
};

export const listGuidelines = async (opts?: {
  projectRoot?: string;
}): Promise<GuidelineInfo[]> => {
  const projectRoot = opts?.projectRoot ?? getProjectRoot();
  const files = globSync(`${GUIDELINES_DIR}/*.md`, {
    cwd: projectRoot,
  })
    .filter((file) => file !== TEMPLATE_FILE)
    .sort();

  return await Promise.all(
    files.map(async (file) => {
      const source = await readTextFile({ filePath: file, projectRoot });
      const { fileMatcher } = parseFrontmatter(source);
      const title = parseGuidelineTitle({ guidelineFile: file, source });
      return {
        file,
        fileMatcher,
        name: basename(file, ".md"),
        title,
      };
    })
  );
};
