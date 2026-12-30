import {
  getOpt,
  type HandlerArgs,
  type Option,
  output,
} from "@felixarntz/cli-utils";
import { listVerifiers } from "../util/discovery";

export const name = "list";
export const description =
  "Lists verifiers in .agents/verifiers along with their matching guideline metadata.";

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
  const verifiers = await listVerifiers();

  if (asJson) {
    output(JSON.stringify(verifiers, null, 2));
    return;
  }

  if (verifiers.length === 0) {
    output("No verifiers found.");
    return;
  }

  for (const verifier of verifiers) {
    output(`${verifier.title} (${verifier.file})`);
    output(`  Guideline: ${verifier.guidelineFile}`);
    output("  File matchers:");
    for (const pattern of verifier.fileMatcher) {
      output(`    - ${pattern}`);
    }
  }
};
