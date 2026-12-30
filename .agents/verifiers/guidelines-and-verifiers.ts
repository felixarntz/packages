#!/usr/bin/env node

import { globSync, statSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import {
  type FileVerifierViolation,
  getProjectRoot,
  readTextFile,
  runVerifier,
} from "@felixarntz/gv/api";

const RULE_HEADING_REGEX =
  /^(?<acronym>[A-Z]+)-(?<number>[1-9][0-9]*):[ \t]+\S/u;
const LINE_SPLIT_REGEX = /\r\n?|\n/u;
const OPENING_FENCE_REGEX = /^ {0,3}(?<fence>`{3,}|~{3,})/u;
const CLOSING_FENCE_REGEX = /^ {0,3}(?<fence>`+|~+)[ \t]*$/u;
const H2_HEADING_REGEX = /^ {0,3}##[ \t]+(?<heading>.*)$/u;

const projectRoot = getProjectRoot();

const getLevelTwoHeadings = (source: string): string[] => {
  const headings: string[] = [];
  let fence: string | undefined;

  for (const line of source.split(LINE_SPLIT_REGEX)) {
    if (fence !== undefined) {
      const closingFence = line.match(CLOSING_FENCE_REGEX)?.groups?.fence;
      if (
        closingFence !== undefined &&
        closingFence[0] === fence[0] &&
        closingFence.length >= fence.length
      ) {
        fence = undefined;
      }
      continue;
    }

    const openingFence = line.match(OPENING_FENCE_REGEX)?.groups?.fence;
    if (openingFence !== undefined) {
      fence = openingFence;
      continue;
    }

    const heading = line.match(H2_HEADING_REGEX)?.groups?.heading;
    if (heading !== undefined) {
      headings.push(heading);
    }
  }

  return headings;
};

const validateGuidelineHeadings = (opts: {
  file: string;
  guidelineByAcronym: Map<string, string>;
  reportViolation: (violation: FileVerifierViolation) => void;
  source: string;
}): void => {
  const { file, guidelineByAcronym, reportViolation, source } = opts;
  const ruleNumbers = new Set<string>();
  const acronyms = new Set<string>();

  for (const heading of getLevelTwoHeadings(source)) {
    const groups = heading.match(RULE_HEADING_REGEX)?.groups;
    const acronym = groups?.acronym;
    const number = groups?.number;
    if (acronym === undefined || number === undefined) {
      reportViolation({ file, violationCode: "GV-2" });
      continue;
    }

    if (ruleNumbers.has(number)) {
      reportViolation({ file, violationCode: "GV-2" });
    }
    ruleNumbers.add(number);
    acronyms.add(acronym);
  }

  if (acronyms.size !== 1) {
    reportViolation({ file, violationCode: "GV-2" });
  }
  for (const acronym of acronyms) {
    const firstFile = guidelineByAcronym.get(acronym);
    if (firstFile === undefined) {
      guidelineByAcronym.set(acronym, file);
    } else {
      reportViolation({ file: firstFile, violationCode: "GV-2" });
      reportViolation({ file, violationCode: "GV-2" });
    }
  }
};

await runVerifier(async ({ reportViolation }) => {
  const guidelineNames = new Set<string>();
  const guidelineByAcronym = new Map<string, string>();

  const guidelineFiles = globSync(".agents/guidelines/**/*.md", {
    cwd: projectRoot,
  })
    .filter(
      (file) =>
        file !== ".agents/guidelines/_TEMPLATE.md" &&
        statSync(resolve(projectRoot, file)).isFile()
    )
    .sort();

  const guidelineSources = await Promise.all(
    guidelineFiles.map(async (file) => ({
      file,
      source: await readTextFile(file),
    }))
  );

  for (const { file, source } of guidelineSources) {
    if (dirname(file) === ".agents/guidelines") {
      guidelineNames.add(basename(file, ".md"));
    } else {
      reportViolation({ file, violationCode: "GV-1" });
    }

    validateGuidelineHeadings({
      file,
      guidelineByAcronym,
      reportViolation,
      source,
    });
  }

  for (const file of globSync(".agents/verifiers/**/*.ts", {
    cwd: projectRoot,
  }).sort()) {
    if (!statSync(resolve(projectRoot, file)).isFile()) {
      continue;
    }
    if (
      dirname(file) !== ".agents/verifiers" ||
      !guidelineNames.has(basename(file, ".ts"))
    ) {
      reportViolation({ file, violationCode: "GV-3" });
    }
  }
});
