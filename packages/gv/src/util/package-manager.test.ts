import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  detectPackageManager,
  getVerifiersHookCommand,
} from "./package-manager";

describe("package manager detection", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    await Promise.all(
      tempDirs.splice(0).map((dir) => rm(dir, { force: true, recursive: true }))
    );
  });

  it("detects pnpm, bun, and npm from packageManager field and lockfiles", async () => {
    const pnpmDir = await mkdtemp(path.join(tmpdir(), "gv-pm-pnpm-"));
    tempDirs.push(pnpmDir);
    await writeFile(
      path.join(pnpmDir, "package.json"),
      JSON.stringify({ packageManager: "pnpm@11.0.0" })
    );
    expect(await detectPackageManager({ projectRoot: pnpmDir })).toBe("pnpm");
    expect(await getVerifiersHookCommand({ projectRoot: pnpmDir })).toBe(
      "pnpm gv verifiers run --modified"
    );

    const bunDir = await mkdtemp(path.join(tmpdir(), "gv-pm-bun-"));
    tempDirs.push(bunDir);
    await writeFile(path.join(bunDir, "bun.lock"), "");
    expect(await detectPackageManager({ projectRoot: bunDir })).toBe("bun");
    expect(await getVerifiersHookCommand({ projectRoot: bunDir })).toBe(
      "bun run gv verifiers run --modified"
    );

    const npmScriptDir = await mkdtemp(path.join(tmpdir(), "gv-pm-npm-"));
    tempDirs.push(npmScriptDir);
    await writeFile(
      path.join(npmScriptDir, "package.json"),
      JSON.stringify({ scripts: { gv: "gv" } })
    );
    expect(await detectPackageManager({ projectRoot: npmScriptDir })).toBe(
      "npm"
    );
    expect(await getVerifiersHookCommand({ projectRoot: npmScriptDir })).toBe(
      "npm run gv -- verifiers run --modified"
    );

    const npmNoScriptDir = await mkdtemp(path.join(tmpdir(), "gv-pm-npm2-"));
    tempDirs.push(npmNoScriptDir);
    expect(await getVerifiersHookCommand({ projectRoot: npmNoScriptDir })).toBe(
      "npm exec -- gv verifiers run --modified"
    );
  });
});
