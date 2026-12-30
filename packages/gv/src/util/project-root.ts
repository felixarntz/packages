import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

export const GUIDELINES_DIR = ".agents/guidelines";
export const VERIFIERS_DIR = ".agents/verifiers";
export const TEMPLATE_FILE = ".agents/guidelines/_TEMPLATE.md";
export const META_GUIDELINE_FILE =
  ".agents/guidelines/guidelines-and-verifiers.md";
export const META_VERIFIER_FILE =
  ".agents/verifiers/guidelines-and-verifiers.ts";
export const VERIFIERS_PACKAGE_JSON_FILE = ".agents/verifiers/package.json";

export const getProjectRoot = (opts?: { cwd?: string }): string => {
  const cwd = resolve(opts?.cwd ?? process.cwd());
  try {
    const topLevel = execFileSync("git", ["rev-parse", "--show-toplevel"], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (topLevel.length > 0) {
      return topLevel;
    }
  } catch {
    return cwd;
  }
  return cwd;
};
