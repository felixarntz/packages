import {
  getOpt,
  type HandlerArgs,
  type Option,
  output,
} from "@felixarntz/cli-utils";
import { listGuidelines } from "../util/guideline";

export const name = "list";
export const description =
  "Lists guidelines in .agents/guidelines with their titles and file matchers.";

export const options: Option[] = [
  {
    boolean: true,
    description: "Output results as JSON",
    name: "json",
  },
];

export const handler = async (...handlerArgs: HandlerArgs): Promise<void> => {
  const opt = getOpt(handlerArgs);
  const asJson = Boolean(opt["json"]);
  const guidelines = await listGuidelines();

  if (asJson) {
    output(JSON.stringify(guidelines, null, 2));
    return;
  }

  if (guidelines.length === 0) {
    output("No guidelines found.");
    return;
  }

  for (const guideline of guidelines) {
    output(`${guideline.title} (${guideline.file})`);
    output("  File matchers:");
    for (const pattern of guideline.fileMatcher) {
      output(`    - ${pattern}`);
    }
  }
};
