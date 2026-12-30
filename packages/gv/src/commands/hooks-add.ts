import { mkdir, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import {
  getOpt,
  type HandlerArgs,
  logger,
  type Option,
  output,
} from "@felixarntz/cli-utils";
import { fileExists, readTextFile } from "../util/file";
import { getVerifiersHookCommand } from "../util/package-manager";
import { getProjectRoot } from "../util/project-root";

export const name = "add";
export const description =
  "Adds a Stop hook that runs gv verifiers to one or more JSON agent hook files.";

export const options: Option[] = [
  {
    description: "Repository-relative path to a JSON hook configuration file",
    name: "files",
    required: true,
    variadic: true,
  },
];

const isJsonObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const validateRelativeFilePath = (opts: {
  filePath: string;
  projectRoot: string;
}): string => {
  const { filePath, projectRoot } = opts;
  const resolved = resolve(projectRoot, filePath);
  const rel = relative(projectRoot, resolved);
  if (
    filePath.length === 0 ||
    isAbsolute(filePath) ||
    rel === ".." ||
    rel.startsWith(`..${sep}`)
  ) {
    throw new Error(`Path "${filePath}" must be relative to the repo root.`);
  }
  return resolved;
};

const hasMatchingStopHook = (opts: {
  command: string;
  stopEntries: unknown[];
}): boolean => {
  for (const entry of opts.stopEntries) {
    if (!(isJsonObject(entry) && Array.isArray(entry["hooks"]))) {
      continue;
    }
    for (const hook of entry["hooks"]) {
      if (
        isJsonObject(hook) &&
        hook["type"] === "command" &&
        hook["command"] === opts.command
      ) {
        return true;
      }
    }
  }
  return false;
};

type HookFileResult =
  | { filePath: string; status: "created" | "skipped" | "updated" }
  | { filePath: string; reason: string; status: "incompatible" };

const mergeStopHook = (opts: {
  command: string;
  config: Record<string, unknown>;
  filePath: string;
}): { changed: boolean; incompatibility?: string } => {
  const { command, config, filePath } = opts;

  let hooksObj: Record<string, unknown>;
  if (config["hooks"] === undefined) {
    hooksObj = Object.create(null);
    config["hooks"] = hooksObj;
  } else if (isJsonObject(config["hooks"])) {
    hooksObj = config["hooks"];
  } else {
    return {
      changed: false,
      incompatibility: `Expected "hooks" to be an object in "${filePath}".`,
    };
  }

  let stopEntries: unknown[];
  if (hooksObj["Stop"] === undefined) {
    stopEntries = [];
    hooksObj["Stop"] = stopEntries;
  } else if (Array.isArray(hooksObj["Stop"])) {
    stopEntries = hooksObj["Stop"];
  } else {
    return {
      changed: false,
      incompatibility: `Expected "hooks.Stop" to be an array in "${filePath}".`,
    };
  }

  if (hasMatchingStopHook({ command, stopEntries })) {
    return { changed: false };
  }

  stopEntries.push({
    hooks: [
      {
        command,
        statusMessage: "Running guideline verifiers",
        type: "command",
      },
    ],
  });
  return { changed: true };
};

const addHookToFile = async (opts: {
  command: string;
  filePath: string;
  projectRoot: string;
}): Promise<HookFileResult> => {
  const { command, filePath, projectRoot } = opts;
  const absolutePath = validateRelativeFilePath({ filePath, projectRoot });
  const exists = await fileExists({ filePath, projectRoot });

  let config: Record<string, unknown>;
  if (exists) {
    const raw = await readTextFile({ filePath, projectRoot });
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      return {
        filePath,
        reason: `Failed to parse JSON in "${filePath}": ${error instanceof Error ? error.message : String(error)}`,
        status: "incompatible",
      };
    }
    if (!isJsonObject(parsed)) {
      return {
        filePath,
        reason: `Expected root JSON value to be an object in "${filePath}".`,
        status: "incompatible",
      };
    }
    config = parsed;
  } else {
    config = Object.create(null);
  }

  const { changed, incompatibility } = mergeStopHook({
    command,
    config,
    filePath,
  });
  if (incompatibility !== undefined) {
    return { filePath, reason: incompatibility, status: "incompatible" };
  }
  if (!changed) {
    return { filePath, status: "skipped" };
  }

  await mkdir(dirname(absolutePath), { recursive: true });
  await writeFile(absolutePath, `${JSON.stringify(config, null, 2)}\n`, "utf8");
  return { filePath, status: exists ? "updated" : "created" };
};

export const handler = async (...handlerArgs: HandlerArgs): Promise<void> => {
  const opt = getOpt(handlerArgs);
  const files = Array.isArray(opt["files"]) ? opt["files"] : [];
  if (files.length === 0) {
    throw new Error("Missing required option: --files");
  }

  const projectRoot = getProjectRoot();
  const command = await getVerifiersHookCommand({ projectRoot });

  const results = await Promise.all(
    files.map((filePath) => addHookToFile({ command, filePath, projectRoot }))
  );

  for (const result of results) {
    if (result.status === "created") {
      output(`Created ${result.filePath}`);
    } else if (result.status === "updated") {
      output(`Updated ${result.filePath}`);
    } else if (result.status === "incompatible") {
      logger.warn(`Skipped ${result.filePath}: ${result.reason}`);
    } else {
      output(`Skipped ${result.filePath} (hook already exists)`);
    }
  }
};
