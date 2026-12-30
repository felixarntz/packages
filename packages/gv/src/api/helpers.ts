import { basename, extname } from "node:path";
import {
  fileExists as projectFileExists,
  readTextFile as projectReadTextFile,
} from "../util/file";
import {
  GUIDELINES_DIR,
  getProjectRoot as resolveProjectRoot,
  VERIFIERS_DIR,
} from "../util/project-root";

const getVerifierName = (): string => {
  const [, scriptPath] = process.argv;
  if (!scriptPath) {
    throw new Error("Unable to determine the current verifier script path.");
  }
  return basename(scriptPath, extname(scriptPath));
};

export const getProjectRoot = (): string => resolveProjectRoot();

export const fileExists = (filePath: string): Promise<boolean> =>
  projectFileExists({ filePath });

export const readTextFile = (filePath: string): Promise<string> =>
  projectReadTextFile({ filePath });

export const getGuidelineFile = (): string =>
  `${GUIDELINES_DIR}/${getVerifierName()}.md`;

export const getVerifierFile = (): string =>
  `${VERIFIERS_DIR}/${getVerifierName()}.ts`;
