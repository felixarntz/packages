import { resolve } from "node:path";
import {
  fileExists as cliFileExists,
  readTextFile as cliReadTextFile,
} from "@felixarntz/cli-utils";
import { getProjectRoot } from "./project-root";

export const fileExists = (opts: {
  filePath: string;
  projectRoot?: string;
}): Promise<boolean> => {
  const projectRoot = opts.projectRoot ?? getProjectRoot();
  return cliFileExists(resolve(projectRoot, opts.filePath));
};

export const readTextFile = (opts: {
  filePath: string;
  projectRoot?: string;
}): Promise<string> => {
  const projectRoot = opts.projectRoot ?? getProjectRoot();
  return cliReadTextFile({ filePath: resolve(projectRoot, opts.filePath) });
};
