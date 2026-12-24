import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { handler } from "./update-since";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirs
      .splice(0, tempDirs.length)
      .map((dir) => fs.rm(dir, { force: true, recursive: true }))
  );
});

describe("update-since", () => {
  it("preserves prefixes when replacing @since tags and string literals", async () => {
    const pluginDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "wp-plugins-cli-update-since-")
    );
    tempDirs.push(pluginDir);

    const phpPath = path.join(pluginDir, "plugin.php");
    await fs.writeFile(
      phpPath,
      [
        "<?php",
        "/**",
        " * Example function.",
        " *",
        " * @since n.e.x.t",
        " */",
        "function example() {",
        "  _doing_it_wrong( __FUNCTION__, 'Message', 'n.e.x.t' );",
        "  _deprecated_function( __FUNCTION__, 'prefix-n.e.x.t' );",
        "}",
        "",
      ].join("\n"),
      "utf8"
    );

    await handler({ version: "1.2.3" }, pluginDir);

    const updated = await fs.readFile(phpPath, "utf8");
    expect(updated).toContain(" * @since 1.2.3\n");
    expect(updated).toContain(
      "  _doing_it_wrong( __FUNCTION__, 'Message', '1.2.3' );\n"
    );
    expect(updated).toContain(
      "  _deprecated_function( __FUNCTION__, 'prefix-1.2.3' );\n"
    );
  });
});
