import { confirm, input, select } from "@inquirer/prompts";
import type { Option, OptionsInput } from "./options";

export const promptMissingOption = (opts: {
  inputValue?: string | boolean;
  option: Option;
}): Promise<string | boolean> => {
  const { inputValue, option } = opts;
  if (inputValue !== undefined) {
    return Promise.resolve(inputValue);
  }

  let message = "";
  // Not-so-great fallback. Always provide descriptions!
  if (option.description && option.boolean) {
    message = `Set ${lowercaseFirstLetter(option.description)}`;
  } else if (option.description && option.choices) {
    message = `Select the ${lowercaseFirstLetter(option.description)}`;
  } else if (option.description) {
    message = `Enter the ${lowercaseFirstLetter(option.description)}`;
  } else if (option.boolean) {
    message = `Set whether to enable '${option.name}'`;
  } else if (option.choices) {
    message = `Select the value for '${option.name}'`;
  } else {
    message = `Enter the value for '${option.name}'`;
  }

  if (option.boolean) {
    return confirm({
      message,
    });
  }

  if (option.choices) {
    return select({
      choices: option.choices,
      default: option.defaults,
      message,
    });
  }

  return input({
    default: option.defaults,
    message,
    required: option.required ?? false,
  });
};

export const promptMissingOptions = async (opts: {
  inquireBooleanFlags?: boolean;
  options: Option[];
  optionsInput: OptionsInput;
}): Promise<OptionsInput> => {
  const { inquireBooleanFlags, options, optionsInput } = opts;
  const completeOptionsInput: OptionsInput = { ...optionsInput };

  for (const option of options) {
    if (option.positional) {
      continue;
    }
    if (!inquireBooleanFlags && option.boolean) {
      continue;
    }
    const flagName = option.name;
    // biome-ignore lint/performance/noAwaitInLoops: prompts must be answered one at a time
    completeOptionsInput[flagName] = await promptMissingOption({
      inputValue: optionsInput[flagName],
      option,
    });
  }

  return completeOptionsInput;
};

const lowercaseFirstLetter = (str: string): string => {
  // If the second character is uppercase, we assume it's an acronym and leave it as is.
  if (str.length > 1 && str.charAt(1) === str.charAt(1).toUpperCase()) {
    return str;
  }
  return str.charAt(0).toLowerCase() + str.slice(1);
};
