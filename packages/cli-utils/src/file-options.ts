import { readTextFile } from "./fs";
import type { Option, OptionsInput, OptionValue } from "./options";
import { normalizeAbsolutePath } from "./paths";

const isMissingValue = (value: OptionValue | undefined): boolean =>
  value === undefined || (Array.isArray(value) && value.length === 0);

const resolveOptionValue = (opts: {
  option: Option;
  value?: OptionValue;
}): OptionValue | undefined => {
  const { option, value } = opts;
  if (isMissingValue(value)) {
    if (option.defaults !== undefined) {
      return option.variadic ? [option.defaults] : option.defaults;
    }
    if (option.required) {
      throw new Error(`Missing required option: --${option.name}`);
    }
    return value;
  }
  if (option.required && typeof value === "string" && value.trim() === "") {
    throw new Error(`Missing required option: --${option.name}`);
  }
  return value;
};

export const parseFileOptions = async (opts: {
  fileOptionNames: string[];
  optionsInput: OptionsInput;
}): Promise<OptionsInput> => {
  const { fileOptionNames, optionsInput } = opts;
  const completeOptionsInput: OptionsInput = { ...optionsInput };

  await Promise.all(
    fileOptionNames.map(async (fileOptionName) => {
      const fileKey = `${fileOptionName}File`;
      const valueKey = fileOptionName;
      if (!optionsInput[fileKey] || optionsInput[valueKey] !== undefined) {
        return;
      }

      const absolutePath = optionsInput[fileKey] as string;
      completeOptionsInput[valueKey] = await readTextFile({
        filePath: absolutePath,
      });
      delete completeOptionsInput[fileKey];
    })
  );

  return completeOptionsInput;
};

export const parseAndValidateFileOptions = async (opts: {
  fileOptionNames: string[];
  options: Option[];
  optionsInput: OptionsInput;
}): Promise<OptionsInput> => {
  const { fileOptionNames, options, optionsInput } = opts;
  const completeOptionsInput = await parseFileOptions({
    fileOptionNames,
    optionsInput,
  });

  for (const option of options) {
    if (option.positional) {
      continue;
    }

    if (!option.required && option.defaults === undefined) {
      continue;
    }

    const resolved = resolveOptionValue({
      option,
      value: completeOptionsInput[option.name],
    });
    if (resolved !== undefined) {
      completeOptionsInput[option.name] = resolved;
    }
  }

  return completeOptionsInput;
};

export const injectFileOptions = (opts: {
  fileOptionNames: string[];
  options: Option[];
}): Option[] => {
  const { fileOptionNames, options } = opts;
  const fileOptionNamesMap = new Set(fileOptionNames);

  const newOptions: Option[] = [];

  for (const option of options) {
    if (option.positional || !fileOptionNamesMap.has(option.name)) {
      newOptions.push(option);
      continue;
    }

    newOptions.push(option);

    let newDescription = "";
    if (option.description) {
      newDescription = `Path to a file containing the ${lowercaseFirstLetter(option.description)}`;
    } else {
      // Fallback, although descriptions should always be provided.
      newDescription = `Path to a file containing the value for '${option.name}'`;
    }

    newOptions.push({
      description: newDescription,
      name: `${option.name}File`,
      parse: (value: string) => normalizeAbsolutePath({ filePath: value }),
    });
  }

  return newOptions;
};

const lowercaseFirstLetter = (str: string): string => {
  // If the second character is uppercase, we assume it's an acronym and leave it as is.
  if (str.length > 1 && str.charAt(1) === str.charAt(1).toUpperCase()) {
    return str;
  }
  return str.charAt(0).toLowerCase() + str.slice(1);
};
