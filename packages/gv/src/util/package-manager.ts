import { fileExists, readTextFile } from "./file";
import { getProjectRoot } from "./project-root";

export type PackageManager = "bun" | "npm" | "pnpm";

const parsePackageManagerField = (
  value: unknown
): PackageManager | undefined => {
  if (typeof value !== "string") {
    return undefined;
  }
  const [name] = value.split("@");
  if (name === "pnpm" || name === "bun" || name === "npm") {
    return name;
  }
  return undefined;
};

const readRootManifest = async (
  projectRoot: string
): Promise<Record<string, unknown> | undefined> => {
  if (!(await fileExists({ filePath: "package.json", projectRoot }))) {
    return undefined;
  }
  try {
    const parsed: unknown = JSON.parse(
      await readTextFile({ filePath: "package.json", projectRoot })
    );
    if (
      parsed !== null &&
      typeof parsed === "object" &&
      !Array.isArray(parsed)
    ) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    return undefined;
  }
  return undefined;
};

export const detectPackageManager = async (opts?: {
  projectRoot?: string;
}): Promise<PackageManager> => {
  const projectRoot = opts?.projectRoot ?? getProjectRoot();
  const manifest = await readRootManifest(projectRoot);
  const fromManifest = parsePackageManagerField(manifest?.["packageManager"]);
  if (fromManifest !== undefined) {
    return fromManifest;
  }

  const [hasPnpmLock, hasBunLock, hasBunLockb, hasNpmLock] = await Promise.all([
    fileExists({ filePath: "pnpm-lock.yaml", projectRoot }),
    fileExists({ filePath: "bun.lock", projectRoot }),
    fileExists({ filePath: "bun.lockb", projectRoot }),
    fileExists({ filePath: "package-lock.json", projectRoot }),
  ]);

  if (hasPnpmLock) {
    return "pnpm";
  }
  if (hasBunLock || hasBunLockb) {
    return "bun";
  }
  if (hasNpmLock) {
    return "npm";
  }
  return "npm";
};

export const hasGvScript = async (opts?: {
  projectRoot?: string;
}): Promise<boolean> => {
  const projectRoot = opts?.projectRoot ?? getProjectRoot();
  const manifest = await readRootManifest(projectRoot);
  const scripts = manifest?.["scripts"];
  return (
    scripts !== null &&
    typeof scripts === "object" &&
    !Array.isArray(scripts) &&
    typeof (scripts as Record<string, unknown>)["gv"] === "string"
  );
};

export const getVerifiersHookCommand = async (opts?: {
  projectRoot?: string;
}): Promise<string> => {
  const projectRoot = opts?.projectRoot ?? getProjectRoot();
  const [packageManager, gvScriptPresent] = await Promise.all([
    detectPackageManager({ projectRoot }),
    hasGvScript({ projectRoot }),
  ]);

  if (packageManager === "pnpm") {
    return "pnpm gv verifiers run --modified";
  }
  if (packageManager === "bun") {
    return "bun run gv verifiers run --modified";
  }
  return gvScriptPresent
    ? "npm run gv -- verifiers run --modified"
    : "npm exec -- gv verifiers run --modified";
};
