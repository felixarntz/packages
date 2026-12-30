import { getOpt, type HandlerArgs, type Option } from "@felixarntz/cli-utils";
import { getApplicableGuidelines, selectInputFiles } from "../util/discovery";
import { logMessage } from "../util/output";

export const name = "discover";
export const description =
  "Discovers guidelines applicable to the selected files.";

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

export const handler = async (...handlerArgs: HandlerArgs): Promise<void> => {
  const opt = getOpt(handlerArgs);
  const paths = Array.isArray(opt["paths"]) ? opt["paths"] : [];
  const staged = Boolean(opt["staged"]);
  const modified = Boolean(opt["modified"]);

  const inputFiles = selectInputFiles({
    modified,
    paths,
    requireSelection: true,
    staged,
  });
  const applicableGuidelines = await getApplicableGuidelines({
    files: inputFiles,
  });

  if (applicableGuidelines.length === 0) {
    logMessage("No applicable guidelines found.");
    return;
  }

  logMessage("Ensure you have read the following guidelines:");
  for (const { guidelineFile } of applicableGuidelines) {
    logMessage(`- \`${guidelineFile}\``);
  }
};
