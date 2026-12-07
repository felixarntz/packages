import { defineConfig, mergeConfig } from "tsdown";
import { sdkBaseConfig } from "../../tsdown.base.ts";

export default defineConfig(
  mergeConfig(sdkBaseConfig, {
    entry: {
      errors: "src/errors/index.ts",
      index: "src/index.ts",
      spec: "src/spec/index.ts",
    },
    outDir: "dist",
  })
);
