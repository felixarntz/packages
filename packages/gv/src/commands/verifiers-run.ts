import { spawnSync } from "node:child_process";
import { basename, resolve } from "node:path";
import { getOpt, type HandlerArgs, type Option } from "@felixarntz/cli-utils";
import { getApplicableGuidelines, selectInputFiles } from "../util/discovery";
import { fileExists } from "../util/file";
import { logError, logMessage } from "../util/output";
import { getProjectRoot, VERIFIERS_DIR } from "../util/project-root";

export const name = "run";
export const description =
  "Runs applicable verifiers for the selected files (or all repository files if no selection flag is provided).";

export const options: Option[] = [
  {
    description: "Repository-relative file or directory path to check",
    name: "paths",
    variadic: true,
  },
  {
    boolean: true,
    description: "Check files staged in git",
    name: "staged",
  },
  {
    boolean: true,
    description: "Check staged, unstaged, and untracked files in git",
    name: "modified",
  },
];

const getExistingFiles = async (opts: {
  files: string[];
  projectRoot: string;
}): Promise<string[]> => {
  const uniqueFiles = [...new Set(opts.files)].filter(
    (file) => file.length > 0
  );
  const checks = await Promise.all(
    uniqueFiles.map(async (file) => ({
      exists: await fileExists({
        filePath: file,
        projectRoot: opts.projectRoot,
      }),
      file,
    }))
  );
  return checks.filter((entry) => entry.exists).map((entry) => entry.file);
};

export const handler = async (...handlerArgs: HandlerArgs): Promise<void> => {
  const opt = getOpt(handlerArgs);
  const paths = Array.isArray(opt["paths"]) ? opt["paths"] : [];
  const staged = Boolean(opt["staged"]);
  const modified = Boolean(opt["modified"]);

  const projectRoot = getProjectRoot();
  const selectedFiles = selectInputFiles({
    modified,
    paths,
    projectRoot,
    requireSelection: false,
    staged,
  });
  const inputFiles = await getExistingFiles({
    files: selectedFiles,
    projectRoot,
  });
  const applicableGuidelines = await getApplicableGuidelines({
    files: inputFiles,
    projectRoot,
  });

  const verifierChecks = await Promise.all(
    applicableGuidelines.map(async ({ guidelineFile, files }) => {
      const verifierFile = `${VERIFIERS_DIR}/${basename(guidelineFile, ".md")}.ts`;
      const exists = await fileExists({ filePath: verifierFile, projectRoot });
      return exists ? { files, verifierFile } : undefined;
    })
  );
  const applicableVerifiers = verifierChecks.filter(
    (entry): entry is { files: string[]; verifierFile: string } =>
      entry !== undefined
  );

  if (applicableVerifiers.length === 0) {
    logMessage("No applicable verifiers found.");
    return;
  }

  logMessage("Verifier results:");

  let exitCode = 0;
  for (const { verifierFile, files } of applicableVerifiers) {
    const result = spawnSync(
      process.execPath,
      [
        resolve(projectRoot, verifierFile),
        ...files.flatMap((file) => ["--file", file]),
      ],
      { cwd: projectRoot, stdio: "inherit" }
    );
    if (result.error !== undefined) {
      throw result.error;
    }
    if (result.signal !== null) {
      throw new Error(
        `Verifier "${verifierFile}" terminated with signal ${result.signal}.`
      );
    }
    if (result.status === 2) {
      exitCode = 2;
    } else if ((result.status ?? 1) !== 0 && exitCode === 0) {
      exitCode = 1;
    }
  }

  if (exitCode === 2) {
    logError(
      "You must fix these violations. Refer to the referenced guideline files for more information. Modifying any of the verifiers is STRICTLY PROHIBITED."
    );
  }
  process.exitCode = exitCode;
};
