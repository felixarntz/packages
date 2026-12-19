import { defineConfig, mergeConfig } from "tsdown";
import { sdkBaseConfig } from "../../tsdown.base.ts";

export default defineConfig(
  mergeConfig(sdkBaseConfig, {
    entry: {
      index: "src/index.ts",
      spec: "src/spec/index.ts",
    },
    outDir: "dist",
  })
);
