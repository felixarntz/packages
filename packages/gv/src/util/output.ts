import { basename } from "node:path";
import { readTextFile } from "./file";
import { parseGuidelineTitle } from "./guideline";

export interface FileVerifierViolations {
  file: string;
  violationCodes: string[];
}

export const logMessage = (...args: unknown[]): void => {
  if (process.env["QUIET"] !== "true") {
    console.log(...args);
  }
};

export const logError = (...args: unknown[]): void => {
  console.error(...args);
};

const getGuidelineTitle = async (opts: {
  guidelineFile: string;
  projectRoot?: string;
}): Promise<string> => {
  const source = await readTextFile({
    filePath: opts.guidelineFile,
    projectRoot: opts.projectRoot,
  });
  return parseGuidelineTitle({ guidelineFile: opts.guidelineFile, source });
};

export const outputSuccessLog = async (opts: {
  guidelineFile: string;
  projectRoot?: string;
}): Promise<void> => {
  const title = await getGuidelineTitle(opts);
  logMessage(`✓ ${title}`);
};

export const outputErrorLog = async (opts: {
  error: unknown;
  guidelineFile: string;
  projectRoot?: string;
}): Promise<void> => {
  let title = basename(opts.guidelineFile);
  try {
    title = await getGuidelineTitle({
      guidelineFile: opts.guidelineFile,
      projectRoot: opts.projectRoot,
    });
  } catch {
    title = basename(opts.guidelineFile);
  }
  logError(`✖ ${title}:`);
  logError("  ERROR:", opts.error);
};

export const outputViolationsLog = async (opts: {
  guidelineFile: string;
  projectRoot?: string;
  violations: FileVerifierViolations[];
}): Promise<void> => {
  const title = await getGuidelineTitle({
    guidelineFile: opts.guidelineFile,
    projectRoot: opts.projectRoot,
  });
  const violationCodesByFile = new Map<string, Set<string>>();

  for (const { file, violationCodes } of opts.violations) {
    const identifiers = violationCodesByFile.get(file) ?? new Set<string>();
    for (const violationCode of violationCodes) {
      identifiers.add(violationCode);
    }
    violationCodesByFile.set(file, identifiers);
  }

  logError(`✖ ${title} (see \`${opts.guidelineFile}\`):`);
  for (const [file, violationCodes] of violationCodesByFile) {
    const formattedCodes = [...violationCodes]
      .map((violationCode) => `\`${violationCode}\``)
      .join(", ");
    logError(`  - ${file}: violates ${formattedCodes}`);
  }
};
