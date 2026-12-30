#!/usr/bin/env node

import { readTextFile, runVerifier } from "@felixarntz/gv/api";

const RECORD_HELPER_DEFINITION_REGEX =
  /(?:^|\n)[ \t]*(?:export[ \t]+(?:default[ \t]+)?)?(?:(?:async[ \t]+)?function[ \t]+(?:isRecord|createRecord)\b|(?:const|let|var)[ \t]+(?:isRecord|createRecord)\b)/u;

await runVerifier(async ({ files, reportViolation }) => {
  const fileContents = await Promise.all(
    files.map(async (file) => ({
      content: await readTextFile(file),
      file,
    }))
  );

  for (const { content, file } of fileContents) {
    if (RECORD_HELPER_DEFINITION_REGEX.test(content)) {
      reportViolation({ file, violationCode: "REC-1" });
    }
  }
});
