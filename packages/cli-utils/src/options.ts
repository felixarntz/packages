import {
  type BaseArgs,
  type BaseFlags,
  buildApplication,
  buildCommand,
  buildRouteMap,
  type CommandBuilderArguments,
  type CommandContext,
  type CommandFunction,
  run,
} from "@stricli/core";
import {
  injectFileOptions,
  parseAndValidateFileOptions,
  parseFileOptions,
} from "./file-options";
import { logger } from "./logger";
import { promptMissingOptions } from "./prompts";

export type OptionValue = string | string[] | boolean;

export type CommandFlags = Record<string, OptionValue | undefined>;

export type HandlerArgs = [CommandFlags, ...unknown[]];

export type Handler = CommandFunction<CommandFlags, unknown[], CommandContext>;

export type OptionsInput = Record<string, OptionValue>;

export interface Option {
  alias?: string;
  boolean?: boolean;
  choices?: string[];
  defaults?: string;
  description: string;
  name: string;
  parse?: (value: string) => string;
  positional?: boolean;
  required?: boolean;
  variadic?: boolean;
}

export const getArgs = (handlerArgs: HandlerArgs): string[] =>
  handlerArgs.slice(1).map(String);

export const getVariadicArgs = (opts: {
  handlerArgs: HandlerArgs;
  index: number;
}): string[] =>
  opts.handlerArgs
    .slice(opts.index + 1)
    .flatMap((value) => (Array.isArray(value) ? value : [value]))
    .map(String);

export const getOpt = (handlerArgs: HandlerArgs): OptionsInput =>
  handlerArgs[0] as OptionsInput;

const withErrorHandling = (handler: Handler): Handler =>
  async function (this: CommandContext, flags, ...positional) {
    try {
      const result = handler.call(this, flags, ...positional);
      if (result instanceof Promise) {
        await result;
      }
    } catch (error) {
      if (error instanceof Error) {
        logger.error(error.message);
      }
      process.exitCode = 1;
    }
  };

const parseValue = (option: Option): ((value: string) => string) =>
  option.parse ?? ((value: string) => value);

const toCamelCaseRouteName = (name: string): string =>
  name.replace(/-(?<letter>[a-z])/gu, (_, letter: string) =>
    letter.toUpperCase()
  );

const toPositionalParameter = (option: Option) => {
  const parameter: {
    brief: string;
    optional?: true;
    parse: (value: string) => string;
    placeholder: string;
  } = {
    brief: option.description,
    parse: parseValue(option),
    placeholder: option.name,
  };
  if (!option.required) {
    parameter.optional = true;
  }
  return parameter;
};

const toFlagParameter = (option: Option) => {
  if (option.boolean) {
    if (option.variadic) {
      throw new Error(
        `Flag "--${option.name}" cannot be both boolean and variadic`
      );
    }
    return {
      brief: option.description,
      kind: "boolean" as const,
      optional: true as const,
    };
  }
  if (option.choices) {
    if (option.variadic) {
      return {
        brief: option.description,
        kind: "enum" as const,
        optional: true as const,
        placeholder: option.name,
        values: option.choices,
        variadic: true as const,
      };
    }
    return {
      brief: option.description,
      kind: "enum" as const,
      optional: true as const,
      placeholder: option.name,
      values: option.choices,
    };
  }
  if (option.variadic) {
    return {
      brief: option.description,
      kind: "parsed" as const,
      optional: true as const,
      parse: parseValue(option),
      placeholder: option.name,
      variadic: true as const,
    };
  }
  return {
    brief: option.description,
    kind: "parsed" as const,
    optional: true as const,
    parse: parseValue(option),
    placeholder: option.name,
  };
};

export const withCommandOptions = (opts: {
  command: CliCommand;
  fileOptionNames?: string[];
  promptForMissing?: boolean;
}): CliCommand => {
  const { command, fileOptionNames = [], promptForMissing = false } = opts;
  const declaredOptions = command.options;
  const options =
    fileOptionNames.length > 0
      ? injectFileOptions({ fileOptionNames, options: declaredOptions })
      : declaredOptions;
  const handler: Handler = async function (
    this: CommandContext,
    ...handlerArgs: HandlerArgs
  ) {
    let optionsInput: OptionsInput = {
      ...(handlerArgs[0] as OptionsInput),
    };
    if (promptForMissing) {
      optionsInput = await parseFileOptions({
        fileOptionNames,
        optionsInput,
      });
      optionsInput = await promptMissingOptions({
        options: declaredOptions,
        optionsInput,
      });
    }
    optionsInput = await parseAndValidateFileOptions({
      fileOptionNames,
      options: declaredOptions,
      optionsInput,
    });
    return command.handler.call(
      this,
      optionsInput as CommandFlags,
      ...handlerArgs.slice(1)
    );
  };
  return {
    ...command,
    handler,
    options,
  };
};

export interface CliCommand {
  aliases?: string[];
  description: string;
  handler: Handler;
  name: string;
  options: Option[];
}

export interface CliCommandGroup {
  aliases?: string[];
  commands: CliCommandEntry[];
  description: string;
  name: string;
}

export type CliCommandEntry = CliCommand | CliCommandGroup;

type RouteTarget =
  | ReturnType<typeof buildCommand>
  | ReturnType<typeof buildRouteMap>;

const isCliCommandGroup = (entry: CliCommandEntry): entry is CliCommandGroup =>
  "commands" in entry;

const buildCliCommand = (
  command: CliCommand
): ReturnType<typeof buildCommand> => {
  const positionalOptions = command.options.filter(
    (option) => option.positional
  );
  if (positionalOptions.length > 1) {
    throw new Error(
      `Command "${command.name}" defines more than one positional argument`
    );
  }

  const flags: Record<
    string,
    ReturnType<typeof toFlagParameter>
  > = Object.create(null);
  const flagAliases: Record<string, string> = Object.create(null);
  for (const option of command.options) {
    if (option.positional) {
      continue;
    }
    flags[option.name] = toFlagParameter(option);
    if (option.alias) {
      flagAliases[option.alias] = option.name;
    }
  }

  const [positionalOption] = positionalOptions;
  const positional = (() => {
    if (!positionalOption) {
      return;
    }
    if (positionalOption.variadic) {
      return {
        kind: "array" as const,
        minimum: positionalOption.required ? 1 : 0,
        parameter: toPositionalParameter(positionalOption),
      };
    }
    return {
      kind: "tuple" as const,
      parameters: [toPositionalParameter(positionalOption)],
    };
  })();

  /*
   * Flag and positional definitions are built from the runtime Option list, so the
   * generic command builder cannot infer them. The assertion keeps that dynamic
   * registration while still passing a Stricli command builder argument.
   */
  const parameters: {
    aliases: Record<string, string>;
    flags: Record<string, ReturnType<typeof toFlagParameter>>;
    positional?: NonNullable<typeof positional>;
  } = {
    aliases: flagAliases,
    flags,
  };
  if (positional) {
    parameters.positional = positional;
  }
  const builderArguments = {
    docs: { brief: command.description },
    func: withErrorHandling(command.handler) as CommandFunction<
      BaseFlags,
      BaseArgs,
      CommandContext
    >,
    parameters,
  } as CommandBuilderArguments<BaseFlags, BaseArgs, CommandContext>;

  return buildCommand(builderArguments);
};

const buildCliRouteMap = (opts: {
  commands: CliCommandEntry[];
  description: string;
  groupName?: string;
}): ReturnType<typeof buildRouteMap> => {
  const { commands, description, groupName } = opts;
  if (commands.length === 0) {
    throw new Error(
      groupName
        ? `Command group "${groupName}" must define at least one command`
        : "CLI must define at least one command"
    );
  }

  const routes: Record<string, RouteTarget> = Object.create(null);
  const routeAliases: Record<string, string> = Object.create(null);

  for (const entry of commands) {
    const routeName = toCamelCaseRouteName(entry.name);
    routes[routeName] = isCliCommandGroup(entry)
      ? buildCliRouteMap({
          commands: entry.commands,
          description: entry.description,
          groupName: entry.name,
        })
      : buildCliCommand(entry);

    for (const alias of entry.aliases ?? []) {
      routeAliases[alias] = routeName;
    }
  }

  return buildRouteMap({
    aliases: routeAliases,
    docs: { brief: description },
    routes,
  });
};

export const runCli = async (opts: {
  name: string;
  description: string;
  commands: CliCommandEntry[];
}): Promise<void> => {
  const { name, description, commands } = opts;
  const routeMap = buildCliRouteMap({ commands, description });
  const app = buildApplication(routeMap, {
    name,
    scanner: { caseStyle: "allow-kebab-for-camel" },
  });
  await run(app, process.argv.slice(2), { process });
};
