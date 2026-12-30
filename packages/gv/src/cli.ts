import { runCli, withCommandOptions } from "@felixarntz/cli-utils";
import {
  description as guidelinesDiscoverDescription,
  handler as guidelinesDiscoverHandler,
  name as guidelinesDiscoverName,
  options as guidelinesDiscoverOptions,
} from "./commands/guidelines-discover";
import {
  description as guidelinesListDescription,
  handler as guidelinesListHandler,
  name as guidelinesListName,
  options as guidelinesListOptions,
} from "./commands/guidelines-list";
import {
  description as hooksAddDescription,
  handler as hooksAddHandler,
  name as hooksAddName,
  options as hooksAddOptions,
} from "./commands/hooks-add";
import {
  description as initDescription,
  handler as initHandler,
  name as initName,
  options as initOptions,
} from "./commands/init";
import {
  description as verifiersListDescription,
  handler as verifiersListHandler,
  name as verifiersListName,
  options as verifiersListOptions,
} from "./commands/verifiers-list";
import {
  description as verifiersRunDescription,
  handler as verifiersRunHandler,
  name as verifiersRunName,
  options as verifiersRunOptions,
} from "./commands/verifiers-run";

await runCli({
  commands: [
    withCommandOptions({
      command: {
        description: initDescription,
        handler: initHandler,
        name: initName,
        options: initOptions,
      },
    }),
    {
      commands: [
        withCommandOptions({
          command: {
            description: guidelinesListDescription,
            handler: guidelinesListHandler,
            name: guidelinesListName,
            options: guidelinesListOptions,
          },
        }),
        withCommandOptions({
          command: {
            description: guidelinesDiscoverDescription,
            handler: guidelinesDiscoverHandler,
            name: guidelinesDiscoverName,
            options: guidelinesDiscoverOptions,
          },
        }),
      ],
      description: "Inspect and discover repository guidelines",
      name: "guidelines",
    },
    {
      commands: [
        withCommandOptions({
          command: {
            description: hooksAddDescription,
            handler: hooksAddHandler,
            name: hooksAddName,
            options: hooksAddOptions,
          },
        }),
      ],
      description: "Configure agent hooks for running verifiers",
      name: "hooks",
    },
    {
      commands: [
        withCommandOptions({
          command: {
            description: verifiersListDescription,
            handler: verifiersListHandler,
            name: verifiersListName,
            options: verifiersListOptions,
          },
        }),
        withCommandOptions({
          command: {
            description: verifiersRunDescription,
            handler: verifiersRunHandler,
            name: verifiersRunName,
            options: verifiersRunOptions,
          },
        }),
      ],
      description: "Inspect and run repository verifiers",
      name: "verifiers",
    },
  ],
  description: "CLI for repository guidelines and deterministic verifiers.",
  name: "gv",
});
