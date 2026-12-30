import { defineConfig, mergeConfig } from "tsdown";
import { cliBaseConfig, sdkBaseConfig } from "../../tsdown.base.ts";

export default defineConfig([
  mergeConfig(cliBaseConfig, {
    entry: {
      cli: "src/cli.ts",
    },
    outDir: "dist",
  }),
  mergeConfig(sdkBaseConfig, {
    clean: false,
    entry: {
      api: "src/api/index.ts",
    },
    outDir: "dist",
  }),
]);
