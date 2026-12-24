import { confirm, isCancel, select, text } from "@clack/prompts";
import type { Option, OptionsInput } from "./options";

export const promptMissingOption = async (opts: {
  inputValue?: string | boolean;
  option: Option;
}): Promise<string | boolean> => {
  const { inputValue, option } = opts;
  if (inputValue !== undefined) {
    if (
      option.required &&
      typeof inputValue === "string" &&
      inputValue.trim() === ""
    ) {
      throw new Error(`Missing required option: --${option.name}`);
    }
    return inputValue;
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
    const value = await confirm({
      initialValue: false,
      message,
    });
    if (isCancel(value)) {
      throw new Error("Prompt cancelled");
    }
    return value;
  }

  if (option.choices) {
    const value = await select({
      initialValue: option.defaults,
      message,
      options: option.choices.map((choice) => ({ value: choice })),
    });
    if (isCancel(value)) {
      throw new Error("Prompt cancelled");
    }
    return value;
  }

  const value = await text({
    defaultValue: option.defaults,
    initialValue: option.defaults,
    message,
    validate: (entered) =>
      option.required && (entered ?? "").trim() === ""
        ? "This field is required"
        : undefined,
  });
  if (isCancel(value)) {
    throw new Error("Prompt cancelled");
  }
  return value;
};

export const promptMissingOptions = async (opts: {
  options: Option[];
  optionsInput: OptionsInput;
  promptForBooleanFlags?: boolean;
}): Promise<OptionsInput> => {
  const { options, optionsInput, promptForBooleanFlags } = opts;
  const completeOptionsInput: OptionsInput = { ...optionsInput };

  for (const option of options) {
    if (option.positional) {
      continue;
    }
    if (!promptForBooleanFlags && option.boolean) {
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
