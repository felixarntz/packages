import { globSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { readTextFile } from "../util/file";
import {
  matchesFileMatcher,
  parseFrontmatter,
  parseViolationCodes,
} from "../util/guideline";
import {
  type FileVerifierViolations,
  outputErrorLog,
  outputSuccessLog,
  outputViolationsLog,
} from "../util/output";
import { getProjectRoot } from "../util/project-root";
import { getGuidelineFile } from "./helpers";

export interface FileVerifierViolation {
  file: string;
  violationCode: string;
}

const getVerifierInputFiles = (args: string[]): string[] => {
  const { values } = parseArgs({
    allowPositionals: false,
    args,
    options: {
      file: { multiple: true, type: "string" },
    },
  });
  return values.file ?? [];
};

const captureFilePaths = (opts: {
  fileMatcher: string[];
  projectRoot: string;
}): string[] => {
  const { fileMatcher, projectRoot } = opts;
  const patterns = fileMatcher.filter((pattern) => !pattern.startsWith("!"));
  return [...new Set(globSync(patterns, { cwd: projectRoot }))]
    .filter(
      (file) =>
        matchesFileMatcher({ file, fileMatcher }) &&
        statSync(resolve(projectRoot, file)).isFile()
    )
    .sort();
};

export const runVerifier = async (
  callback: (options: {
    files: string[];
    projectRoot: string;
    reportViolation: (violation: FileVerifierViolation) => void;
  }) => void | Promise<void>
): Promise<void> => {
  const projectRoot = getProjectRoot();
  const guidelineFile = getGuidelineFile();

  try {
    const guidelineContents = await readTextFile({
      filePath: guidelineFile,
      projectRoot,
    });
    const violationCodes = parseViolationCodes(guidelineContents);
    const { fileMatcher } = parseFrontmatter(guidelineContents);

    const inputFiles = getVerifierInputFiles(process.argv.slice(2));
    for (const file of inputFiles) {
      if (!matchesFileMatcher({ file, fileMatcher })) {
        throw new Error(
          `Input file "${file}" does not match fileMatcher in guideline file "${guidelineFile}".`
        );
      }
    }
    const files =
      inputFiles.length > 0
        ? inputFiles
        : captureFilePaths({ fileMatcher, projectRoot });

    const violationCodesByFile = new Map<string, Set<string>>();

    const reportViolation = ({
      file,
      violationCode,
    }: FileVerifierViolation): void => {
      if (!violationCodes.has(violationCode)) {
        throw new Error(
          `Invalid violation code "${violationCode}" in guideline file "${guidelineFile}".`
        );
      }

      let fileViolationCodes = violationCodesByFile.get(file);
      if (fileViolationCodes === undefined) {
        fileViolationCodes = new Set<string>();
        violationCodesByFile.set(file, fileViolationCodes);
      }
      fileViolationCodes.add(violationCode);
    };

    await callback({ files, projectRoot, reportViolation });

    if (violationCodesByFile.size === 0) {
      await outputSuccessLog({ guidelineFile, projectRoot });
      process.exitCode = 0;
    } else {
      const violations: FileVerifierViolations[] = [
        ...violationCodesByFile,
      ].map(([file, codes]) => ({
        file,
        violationCodes: [...codes],
      }));
      await outputViolationsLog({ guidelineFile, projectRoot, violations });
      process.exitCode = 2;
    }
  } catch (error) {
    await outputErrorLog({ error, guidelineFile, projectRoot });
    process.exitCode = 1;
  }
};
