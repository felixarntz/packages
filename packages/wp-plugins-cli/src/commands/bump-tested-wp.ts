import {
  getArgs,
  getOpt,
  type HandlerArgs,
  logger,
  normalizeAbsolutePath,
  type Option,
  type OptionsInput,
  readTextFile,
  writeTextFile,
} from "@felixarntz/cli-utils";
import { git } from "../util/git";
import { getReadmeFilePath } from "../util/readme";

export const name = "bump-tested-wp";
export const description =
  "Bumps the Tested Up To WordPress version in the plugin readme and commits the change.";

const TESTED_UP_TO_REGEX = /^Tested up to:(?<separator>\s+)(?<version>.*)$/mu;

export const options: Option[] = [
  {
    description: "Path to the WordPress plugin folder",
    name: "path",
    parse: (value: string) => normalizeAbsolutePath({ filePath: value }),
    positional: true,
  },
  {
    alias: "v",
    description: "WordPress version number to specify in Tested Up To",
    name: "version",
    required: true,
  },
];

interface CommandConfig {
  version: string;
}

const parseOptions = (opt: OptionsInput): CommandConfig => {
  const config: CommandConfig = {
    version: String(opt["version"]),
  };
  return config;
};

export const handler = async (...handlerArgs: HandlerArgs): Promise<void> => {
  const [path] = getArgs(handlerArgs);
  const { version } = parseOptions(getOpt(handlerArgs));

  const pluginPath = path ? path : process.cwd();

  const readmeFilePath = await getReadmeFilePath(pluginPath);
  const readmeFileContents = await readTextFile({ filePath: readmeFilePath });

  const match = readmeFileContents.match(TESTED_UP_TO_REGEX);

  if (!match) {
    logger.error('Could not find "Tested up to" tag in readme file.');
    return;
  }

  const [, separator, oldVersion] = match;

  if (oldVersion.trim() === version) {
    logger.info(`Tested Up To version is already up to date (${version}).`);
    return;
  }

  logger.info(
    `Replacing Tested Up To version from ${oldVersion.trim()} to ${version}...`
  );

  const gitInstance = git(pluginPath);
  const status = await gitInstance.raw([
    "status",
    "--porcelain",
    "--",
    readmeFilePath,
  ]);
  if (status.trim() !== "") {
    logger.error(`Readme file has uncommitted changes: ${readmeFilePath}`);
    return;
  }

  const newReadmeFileContents = readmeFileContents.replace(
    TESTED_UP_TO_REGEX,
    `Tested up to:${separator}${version}`
  );

  await writeTextFile({
    content: newReadmeFileContents,
    filePath: readmeFilePath,
  });

  await gitInstance.add(["--", readmeFilePath]);
  await gitInstance.commit(`Bump tested WordPress version to ${version}.`, [
    "--",
    readmeFilePath,
  ]);
  await gitInstance.push();

  logger.success(
    `Updated Tested Up To version from ${oldVersion.trim()} to ${version}, committed and pushed the change.`
  );
};
