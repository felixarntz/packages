import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handler as initHandler } from "./init";

describe("init command", () => {
  const tempDirs: string[] = [];
  const originalCwd = process.cwd();

  afterEach(async () => {
    process.chdir(originalCwd);
    vi.restoreAllMocks();
    await Promise.all(
      tempDirs.splice(0).map((dir) => rm(dir, { force: true, recursive: true }))
    );
  });

  it("scaffolds missing files and leaves existing files untouched", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "gv-init-"));
    tempDirs.push(dir);
    process.chdir(dir);

    const writeSpy = vi
      .spyOn(process.stdout, "write")
      .mockImplementation(() => true);

    await initHandler({});

    const templateContent = await readFile(
      path.join(dir, ".agents/guidelines/_TEMPLATE.md"),
      "utf8"
    );
    expect(templateContent).toContain("fileMatcher:");
    expect(
      await readFile(
        path.join(dir, ".agents/guidelines/guidelines-and-verifiers.md"),
        "utf8"
      )
    ).toContain("@felixarntz/gv/api");
    expect(
      await readFile(
        path.join(dir, ".agents/verifiers/guidelines-and-verifiers.ts"),
        "utf8"
      )
    ).toContain("@felixarntz/gv/api");

    await writeFile(
      path.join(dir, ".agents/guidelines/_TEMPLATE.md"),
      "custom template\n"
    );
    writeSpy.mockClear();

    await initHandler({});

    expect(
      await readFile(path.join(dir, ".agents/guidelines/_TEMPLATE.md"), "utf8")
    ).toBe("custom template\n");
    const outputText = writeSpy.mock.calls
      .map((call) => String(call[0]))
      .join("");
    expect(outputText).toContain("Skipped .agents/guidelines/_TEMPLATE.md");
  });

  it.each([
    { label: "type commonjs", manifest: { type: "commonjs" } },
    { label: "omitted type", manifest: { name: "demo" } },
  ])(
    "creates .agents/verifiers/package.json when root package.json has $label",
    async ({ manifest }) => {
      const dir = await mkdtemp(path.join(tmpdir(), "gv-init-cjs-"));
      tempDirs.push(dir);
      await writeFile(path.join(dir, "package.json"), JSON.stringify(manifest));
      process.chdir(dir);

      vi.spyOn(process.stdout, "write").mockImplementation(() => true);

      await initHandler({});

      expect(
        JSON.parse(
          await readFile(
            path.join(dir, ".agents/verifiers/package.json"),
            "utf8"
          )
        )
      ).toEqual({ private: true, type: "module" });
    }
  );

  it("skips .agents/verifiers/package.json when root package.json sets type module", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "gv-init-esm-"));
    tempDirs.push(dir);
    await writeFile(
      path.join(dir, "package.json"),
      JSON.stringify({ type: "module" })
    );
    process.chdir(dir);

    vi.spyOn(process.stdout, "write").mockImplementation(() => true);

    await initHandler({});

    await expect(
      readFile(path.join(dir, ".agents/verifiers/package.json"), "utf8")
    ).rejects.toThrow();
  });

  it("adds a gv script to package.json when missing and skips when already present", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "gv-init-pkg-"));
    tempDirs.push(dir);
    await writeFile(
      path.join(dir, "package.json"),
      JSON.stringify({ name: "demo", scripts: { test: "vitest" } }, null, 2)
    );
    process.chdir(dir);

    const writeSpy = vi
      .spyOn(process.stdout, "write")
      .mockImplementation(() => true);

    await initHandler({});

    expect(
      JSON.parse(await readFile(path.join(dir, "package.json"), "utf8"))
    ).toEqual({
      name: "demo",
      scripts: {
        gv: "gv",
        test: "vitest",
      },
    });

    await writeFile(
      path.join(dir, "package.json"),
      JSON.stringify({ name: "demo", scripts: { gv: "custom-gv" } }, null, 2)
    );
    writeSpy.mockClear();

    await initHandler({});

    expect(
      JSON.parse(await readFile(path.join(dir, "package.json"), "utf8"))
    ).toEqual({
      name: "demo",
      scripts: {
        gv: "custom-gv",
      },
    });
    const outputText = writeSpy.mock.calls
      .map((call) => String(call[0]))
      .join("");
    expect(outputText).toContain(
      'Skipped package.json script "gv" (already exists)'
    );
  });
});
