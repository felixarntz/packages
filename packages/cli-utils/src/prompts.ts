import { confirm, isCancel, select, text } from "@clack/prompts";
import type { Option, OptionsInput, OptionValue } from "./options";

const isEmptyRequiredValue = (value: OptionValue): boolean =>
  (typeof value === "string" && value.trim() === "") ||
  (Array.isArray(value) && value.length === 0);

const getPromptMessage = (option: Option): string => {
  // Not-so-great fallback. Always provide descriptions!
  if (option.description && option.boolean) {
    return `Set ${lowercaseFirstLetter(option.description)}`;
  }
  if (option.description && option.choices) {
    return `Select the ${lowercaseFirstLetter(option.description)}`;
  }
  if (option.description) {
    return `Enter the ${lowercaseFirstLetter(option.description)}`;
  }
  if (option.boolean) {
    return `Set whether to enable '${option.name}'`;
  }
  if (option.choices) {
    return `Select the value for '${option.name}'`;
  }
  return `Enter the value for '${option.name}'`;
};

export const promptMissingOption = async (opts: {
  inputValue?: OptionValue;
  option: Option;
}): Promise<OptionValue> => {
  const { inputValue, option } = opts;
  if (inputValue !== undefined) {
    if (option.required && isEmptyRequiredValue(inputValue)) {
      throw new Error(`Missing required option: --${option.name}`);
    }
    return inputValue;
  }

  const message = getPromptMessage(option);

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
