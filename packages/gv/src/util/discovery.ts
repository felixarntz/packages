import { execFileSync } from "node:child_process";
import { globSync, statSync } from "node:fs";
import { basename, isAbsolute, relative, resolve, sep } from "node:path";
import { readTextFile } from "./file";
import {
  listGuidelines,
  matchesFileMatcher,
  parseFrontmatter,
} from "./guideline";
import {
  GUIDELINES_DIR,
  getProjectRoot,
  TEMPLATE_FILE,
  VERIFIERS_DIR,
} from "./project-root";

export interface FileSelectionOptions {
  modified?: boolean;
  paths?: string[];
  projectRoot?: string;
  requireSelection?: boolean;
  staged?: boolean;
}

export interface ApplicableGuideline {
  files: string[];
  guidelineFile: string;
}

export interface VerifierInfo {
  file: string;
  fileMatcher: string[];
  guidelineFile: string;
  name: string;
  title: string;
}

const TRAILING_SLASHES_REGEX = /\/+$/u;

const runGitFileList = (opts: {
  args: string[];
  projectRoot: string;
}): string[] =>
  execFileSync("git", opts.args, {
    cwd: opts.projectRoot,
    encoding: "utf8",
  })
    .split("\0")
    .filter((file) => file.length > 0);

const expandPaths = (opts: {
  paths: string[];
  projectRoot: string;
}): string[] => {
  const { paths, projectRoot } = opts;
  for (const inputPath of paths) {
    const resolvedPath = relative(projectRoot, resolve(projectRoot, inputPath));
    if (
      inputPath.length === 0 ||
      isAbsolute(inputPath) ||
      resolvedPath === ".." ||
      resolvedPath.startsWith(`..${sep}`)
    ) {
      throw new Error(`Path "${inputPath}" must be relative to the repo root.`);
    }
  }

  const patterns = paths.flatMap((inputPath) => [
    inputPath,
    `${inputPath.replace(TRAILING_SLASHES_REGEX, "")}/**`,
  ]);
  return [...new Set(globSync(patterns, { cwd: projectRoot }))].filter((file) =>
    statSync(resolve(projectRoot, file), { throwIfNoEntry: false })?.isFile()
  );
};

const listAllProjectFiles = (projectRoot: string): string[] => {
  try {
    return runGitFileList({
      args: ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
      projectRoot,
    });
  } catch {
    return globSync("**/*", { cwd: projectRoot }).filter((file) =>
      statSync(resolve(projectRoot, file), { throwIfNoEntry: false })?.isFile()
    );
  }
};

export const selectInputFiles = (opts: FileSelectionOptions): string[] => {
  const projectRoot = opts.projectRoot ?? getProjectRoot();
  const paths = opts.paths ?? [];
  const hasPaths = paths.length > 0;
  const hasStaged = Boolean(opts.staged);
  const hasModified = Boolean(opts.modified);
  const activeCount =
    Number(hasPaths) + Number(hasStaged) + Number(hasModified);

  if (activeCount > 1) {
    throw new Error("Use only one of --paths, --staged, or --modified.");
  }

  if (activeCount === 0) {
    if (opts.requireSelection) {
      throw new Error("Pass --paths <path> or --staged or --modified.");
    }
    return listAllProjectFiles(projectRoot);
  }

  if (hasPaths) {
    return expandPaths({ paths, projectRoot });
  }

  if (hasModified) {
    const commands = [
      ["diff", "--staged", "--name-only", "-z"],
      ["diff", "--name-only", "-z"],
      ["ls-files", "--others", "--exclude-standard", "-z"],
    ];
    return [
      ...new Set(
        commands.flatMap((args) => runGitFileList({ args, projectRoot }))
      ),
    ];
  }

  return runGitFileList({
    args: ["diff", "--staged", "--name-only", "-z"],
    projectRoot,
  });
};

export const getApplicableGuidelines = async (opts: {
  files: string[];
  projectRoot?: string;
}): Promise<ApplicableGuideline[]> => {
  const projectRoot = opts.projectRoot ?? getProjectRoot();
  const guidelineFiles = globSync(`${GUIDELINES_DIR}/*.md`, {
    cwd: projectRoot,
  })
    .filter((file) => file !== TEMPLATE_FILE)
    .sort();

  const results = await Promise.all(
    guidelineFiles.map(async (guidelineFile) => {
      const source = await readTextFile({
        filePath: guidelineFile,
        projectRoot,
      });
      const { fileMatcher } = parseFrontmatter(source);
      const matchedFiles = opts.files.filter((file) =>
        matchesFileMatcher({ file, fileMatcher })
      );
      return matchedFiles.length > 0
        ? { files: matchedFiles, guidelineFile }
        : undefined;
    })
  );

  return results.filter(
    (entry): entry is ApplicableGuideline => entry !== undefined
  );
};

export const listVerifiers = async (opts?: {
  projectRoot?: string;
}): Promise<VerifierInfo[]> => {
  const projectRoot = opts?.projectRoot ?? getProjectRoot();
  const guidelines = await listGuidelines({ projectRoot });
  const guidelinesByName = new Map(
    guidelines.map((guideline) => [guideline.name, guideline])
  );

  const verifierFiles = globSync(`${VERIFIERS_DIR}/*.ts`, {
    cwd: projectRoot,
  }).sort();

  const verifiers: VerifierInfo[] = [];
  for (const file of verifierFiles) {
    const name = basename(file, ".ts");
    const guideline = guidelinesByName.get(name);
    if (!guideline) {
      throw new Error(
        `Verifier "${file}" has no matching guideline file "${GUIDELINES_DIR}/${name}.md".`
      );
    }
    verifiers.push({
      file,
      fileMatcher: guideline.fileMatcher,
      guidelineFile: guideline.file,
      name,
      title: guideline.title,
    });
  }

  return verifiers;
};
