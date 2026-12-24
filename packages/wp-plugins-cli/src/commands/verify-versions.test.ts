import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { logger } from "@felixarntz/cli-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handler } from "./verify-versions";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirs
      .splice(0, tempDirs.length)
      .map((dir) => fs.rm(dir, { force: true, recursive: true }))
  );
});

describe("verify-versions", () => {
  it("escapes regex metacharacters in the plugin directory basename", async () => {
    const rootDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "wp-plugins-cli-verify-versions-")
    );
    tempDirs.push(rootDir);

    const pluginSlug = "my-plugin(v1).test";
    const pluginDir = path.join(rootDir, pluginSlug);
    await fs.mkdir(pluginDir);

    await fs.writeFile(
      path.join(pluginDir, "readme.txt"),
      "=== My Plugin ===\nStable tag: 1.2.3\n\n== Changelog ==\n\n= 1.2.3 =\n* Release.\n",
      "utf8"
    );
    await fs.writeFile(
      path.join(pluginDir, `${pluginSlug}.php`),
      [
        "<?php",
        "/**",
        " * Plugin Name: My Plugin",
        " * Version: 1.2.3",
        " */",
        "define( 'MY_PLUGIN(V1)XTEST_VERSION', '9.9.9' );",
        "define( 'MY_PLUGIN(V1).TEST_VERSION', '1.2.3' );",
        "",
      ].join("\n"),
      "utf8"
    );

    const warnSpy = vi.spyOn(logger, "warn");
    await expect(handler({}, pluginDir)).resolves.toBeUndefined();
    expect(warnSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});
