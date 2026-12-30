import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { type HandlerArgs, type Option, output } from "@felixarntz/cli-utils";
import { fileExists, readTextFile } from "../util/file";
import {
  GUIDELINES_DIR,
  getProjectRoot,
  META_GUIDELINE_FILE,
  META_VERIFIER_FILE,
  TEMPLATE_FILE,
  VERIFIERS_DIR,
  VERIFIERS_PACKAGE_JSON_FILE,
} from "../util/project-root";
import {
  GUIDELINE_TEMPLATE_CONTENT,
  META_GUIDELINE_CONTENT,
  META_VERIFIER_CONTENT,
  VERIFIERS_PACKAGE_JSON_CONTENT,
} from "../util/templates";

export const name = "init";
export const description =
  "Scaffolds .agents/guidelines and .agents/verifiers in the repository without overwriting existing files.";

export const options: Option[] = [];

interface ScaffoldFile {
  content: string;
  filePath: string;
}

const SCAFFOLD_FILES: ScaffoldFile[] = [
  {
    content: GUIDELINE_TEMPLATE_CONTENT,
    filePath: TEMPLATE_FILE,
  },
  {
    content: META_GUIDELINE_CONTENT,
    filePath: META_GUIDELINE_FILE,
  },
  {
    content: META_VERIFIER_CONTENT,
    filePath: META_VERIFIER_FILE,
  },
];

const rootTreatsScriptsAsCommonJs = async (
  projectRoot: string
): Promise<boolean> => {
  if (!(await fileExists({ filePath: "package.json", projectRoot }))) {
    return true;
  }
  try {
    const manifest: unknown = JSON.parse(
      await readTextFile({ filePath: "package.json", projectRoot })
    );
    if (manifest === null || typeof manifest !== "object") {
      return true;
    }
    return !("type" in manifest) || manifest.type !== "module";
  } catch {
    return true;
  }
};

const ensureGvPackageScript = async (
  projectRoot: string
): Promise<"added" | "missing" | "skipped"> => {
  if (!(await fileExists({ filePath: "package.json", projectRoot }))) {
    return "missing";
  }

  const raw = await readTextFile({ filePath: "package.json", projectRoot });
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return "missing";
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return "missing";
  }

  const manifest = parsed as Record<string, unknown>;
  let scripts: Record<string, unknown>;
  if (
    manifest["scripts"] !== null &&
    typeof manifest["scripts"] === "object" &&
    !Array.isArray(manifest["scripts"])
  ) {
    scripts = manifest["scripts"] as Record<string, unknown>;
  } else {
    scripts = Object.create(null);
    manifest["scripts"] = scripts;
  }

  if (typeof scripts["gv"] === "string") {
    return "skipped";
  }

  scripts["gv"] = "gv";
  await writeFile(
    resolve(projectRoot, "package.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
    "utf8"
  );
  return "added";
};

export const handler = async (..._handlerArgs: HandlerArgs): Promise<void> => {
  const projectRoot = getProjectRoot();

  await mkdir(resolve(projectRoot, GUIDELINES_DIR), { recursive: true });
  await mkdir(resolve(projectRoot, VERIFIERS_DIR), { recursive: true });

  const filesToScaffold = (await rootTreatsScriptsAsCommonJs(projectRoot))
    ? [
        ...SCAFFOLD_FILES,
        {
          content: VERIFIERS_PACKAGE_JSON_CONTENT,
          filePath: VERIFIERS_PACKAGE_JSON_FILE,
        },
      ]
    : SCAFFOLD_FILES;

  const [results, scriptStatus] = await Promise.all([
    Promise.all(
      filesToScaffold.map(async (scaffoldFile) => {
        const exists = await fileExists({
          filePath: scaffoldFile.filePath,
          projectRoot,
        });
        if (exists) {
          return {
            filePath: scaffoldFile.filePath,
            status: "skipped" as const,
          };
        }

        await writeFile(
          resolve(projectRoot, scaffoldFile.filePath),
          scaffoldFile.content,
          "utf8"
        );
        return {
          filePath: scaffoldFile.filePath,
          status: "created" as const,
        };
      })
    ),
    ensureGvPackageScript(projectRoot),
  ]);

  for (const result of results) {
    if (result.status === "created") {
      output(`Created ${result.filePath}`);
    } else {
      output(`Skipped ${result.filePath} (already exists)`);
    }
  }

  if (scriptStatus === "added") {
    output('Added "gv" script to package.json');
  } else if (scriptStatus === "skipped") {
    output('Skipped package.json script "gv" (already exists)');
  }
};
