export const GUIDELINE_TEMPLATE_CONTENT = `---
fileMatcher: # globs matched against changed file paths; guideline file is skipped if none match; test files (e.g. *.test.ts, *.test-d.ts) are always excluded
  - 'src/**'
  - '!src/special-file.ts' # exclusions (prefixed with !) are supported and will not trigger this guideline
---

# My Guidelines

One-line description of what this set of guidelines covers.

## XX-1: Imperative one-line statement of the law

- **Severity**: blocker | warning
- **Applies to**: optional narrower scope than the \`fileMatcher\` frontmatter (prose description)
- **Sources**: relevant decision/discussion links (e.g. issues, PRs, broader documentation)

State the durable requirement and the serious consequence of violating it in one sentence.
Keep the scope and known exceptions explicit. Link detailed implementation guidance rather
than copying it here. Prefer a deterministic check when the requirement can be enforced that way.
`;

export const META_GUIDELINE_CONTENT = `---
fileMatcher:
  - '.agents/guidelines/**'
  - '.agents/verifiers/**'
---

# Guidelines and Verifiers

Guidelines for adding and editing repository guidelines and their verifiers.

## GV-1: Scope each guideline to the files its rules govern

- **Severity**: blocker

Start with [\`_TEMPLATE.md\`](_TEMPLATE.md) and save the guideline as \`.agents/guidelines/<name>.md\`. Set \`fileMatcher\` to repository-relative globs that cover the files governed by the rules. Use exclusions for intentional exceptions. Discovery ignores the template and excludes test files from matching.

Use one H1 title and put each rule in an H2 section. State a durable requirement, why violating it matters, and any narrower scope or exceptions. Include the severity and link relevant decisions or implementation guidance instead of copying them. Keep requirements in the guideline, not in the skill or verifier.

## GV-2: Give each rule a stable, unique ID

- **Severity**: blocker

Write each rule heading as \`## ACRONYM-1: Imperative rule title\`. Use one uppercase acronym per guideline, with distinct positive integers for its rules. Reserve that acronym for this guideline alone, even if another guideline would use different numbers. Keep existing IDs stable when editing or reordering rules so past verifier output still refers to the same requirements.

## GV-3: Give each guideline at most one matching verifier

- **Severity**: blocker

Add a verifier when at least one part of the guideline can be checked deterministically. Leave judgment-based requirements to review. Combine deterministic checks for all applicable sections in a single \`.agents/verifiers/<name>.ts\` file with the same basename as its guideline. Never add a verifier without a matching guideline. Rename or remove the verifier along with its guideline.

Use \`runVerifier\` from \`@felixarntz/gv/api\` and report violations with the exact rule IDs in the guideline. The runner selects input files using the guideline's \`fileMatcher\`; a verifier may read other repository files when necessary to evaluate a rule.

## GV-4: Keep verifier-specific helpers in the verifier

- **Severity**: blocker

Keep the verifier's implementation, including any helpers specific to it, in the verifier file. Reuse shared helpers from \`@felixarntz/gv/api\`, and keep individual verifiers self-contained and independent of each other.
`;

export const VERIFIERS_PACKAGE_JSON_CONTENT = `${JSON.stringify(
  {
    private: true,
    type: "module",
  },
  null,
  2
)}\n`;

export const META_VERIFIER_CONTENT = `#!/usr/bin/env node

import { globSync, statSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import {
  type FileVerifierViolation,
  getProjectRoot,
  readTextFile,
  runVerifier,
} from "@felixarntz/gv/api";

const RULE_HEADING_REGEX =
  /^(?<acronym>[A-Z]+)-(?<number>[1-9][0-9]*):[ \\t]+\\S/u;
const LINE_SPLIT_REGEX = /\\r\\n?|\\n/u;
const OPENING_FENCE_REGEX = /^ {0,3}(?<fence>\`{3,}|~{3,})/u;
const CLOSING_FENCE_REGEX = /^ {0,3}(?<fence>\`+|~+)[ \\t]*$/u;
const H2_HEADING_REGEX = /^ {0,3}##[ \\t]+(?<heading>.*)$/u;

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
`;
