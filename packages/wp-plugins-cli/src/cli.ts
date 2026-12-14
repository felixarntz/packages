import { runCli, withCommandOptions } from "@felixarntz/cli-utils";
import dotenv from "dotenv";
import {
  description as bumpTestedWpDescription,
  handler as bumpTestedWpHandler,
  name as bumpTestedWpName,
  options as bumpTestedWpOptions,
} from "./commands/bump-tested-wp";
import {
  description as generateChangelogDescription,
  handler as generateChangelogHandler,
  name as generateChangelogName,
  options as generateChangelogOptions,
} from "./commands/generate-changelog";
import {
  description as getPluginsDescription,
  handler as getPluginsHandler,
  name as getPluginsName,
  options as getPluginsOptions,
} from "./commands/get-plugins";
import {
  description as updateSinceDescription,
  handler as updateSinceHandler,
  name as updateSinceName,
  options as updateSinceOptions,
} from "./commands/update-since";
import {
  description as verifyVersionsDescription,
  handler as verifyVersionsHandler,
  name as verifyVersionsName,
  options as verifyVersionsOptions,
} from "./commands/verify-versions";

dotenv.config();

await runCli({
  commands: [
    withCommandOptions({
      command: {
        aliases: ["tested"],
        description: bumpTestedWpDescription,
        handler: bumpTestedWpHandler,
        name: bumpTestedWpName,
        options: bumpTestedWpOptions,
      },
    }),
    withCommandOptions({
      command: {
        aliases: ["changelog"],
        description: generateChangelogDescription,
        handler: generateChangelogHandler,
        name: generateChangelogName,
        options: generateChangelogOptions,
      },
    }),
    withCommandOptions({
      command: {
        aliases: ["plugins"],
        description: getPluginsDescription,
        handler: getPluginsHandler,
        name: getPluginsName,
        options: getPluginsOptions,
      },
    }),
    withCommandOptions({
      command: {
        aliases: ["since"],
        description: updateSinceDescription,
        handler: updateSinceHandler,
        name: updateSinceName,
        options: updateSinceOptions,
      },
    }),
    withCommandOptions({
      command: {
        aliases: ["versions"],
        description: verifyVersionsDescription,
        handler: verifyVersionsHandler,
        name: verifyVersionsName,
        options: verifyVersionsOptions,
      },
    }),
  ],
  description: "CLI with various tools for WordPress plugin maintenance",
  name: "wp-plugins",
});
