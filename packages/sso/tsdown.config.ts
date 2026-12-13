import { defineConfig, mergeConfig } from "tsdown";
import { sdkBaseConfig } from "../../tsdown.base.ts";

export default defineConfig(
  mergeConfig(sdkBaseConfig, {
    entry: {
      index: "src/index.ts",
      next: "src/next.ts",
    },
    outDir: "dist",
  })
);
