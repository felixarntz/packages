import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { simpleGit } from "simple-git";
import { afterEach, describe, expect, it } from "vitest";
import { handler } from "./bump-tested-wp";

const tempDirs: string[] = [];

async function createTempGitFixture(): Promise<{
  bareDir: string;
  repoDir: string;
}> {
  const rootDir = await fs.mkdtemp(
    path.join(os.tmpdir(), "wp-plugins-cli-bump-tested-")
  );
  tempDirs.push(rootDir);

  const bareDir = path.join(rootDir, "remote.git");
  const repoDir = path.join(rootDir, "plugin");
  await fs.mkdir(bareDir);
  await fs.mkdir(repoDir);

  await simpleGit(bareDir).init(true, ["-b", "main"]);

  const repoGit = simpleGit(repoDir);
  await repoGit.init(["-b", "main"]);
  await repoGit.addConfig("user.name", "Test User");
  await repoGit.addConfig("user.email", "test@example.com");
  await repoGit.addConfig("commit.gpgsign", "false");
  await repoGit.addRemote("origin", bareDir);

  await fs.writeFile(
    path.join(repoDir, "readme.txt"),
    "=== Test Plugin ===\nTested up to: 6.7\nStable tag: 1.0.0\n",
    "utf8"
  );
  await repoGit.add("readme.txt");
  await repoGit.commit("Initial commit");
  await repoGit.push(["-u", "origin", "main"]);

  return { bareDir, repoDir };
}

afterEach(async () => {
  await Promise.all(
    tempDirs
      .splice(0, tempDirs.length)
      .map((dir) => fs.rm(dir, { force: true, recursive: true }))
  );
});

describe("bump-tested-wp", () => {
  it("commits and pushes only the readme file while leaving unrelated staged changes untouched", async () => {
    const { bareDir, repoDir } = await createTempGitFixture();
    const repoGit = simpleGit(repoDir);

    await fs.writeFile(
      path.join(repoDir, "secret-wip.txt"),
      "do-not-publish\n",
      "utf8"
    );
    await repoGit.add("secret-wip.txt");

    await handler({ version: "6.8" }, repoDir);

    const updatedReadme = await fs.readFile(
      path.join(repoDir, "readme.txt"),
      "utf8"
    );
    expect(updatedReadme).toContain("Tested up to: 6.8");

    const pushedFiles = await simpleGit(bareDir).raw([
      "show",
      "--name-only",
      "--pretty=format:",
      "main",
    ]);
    expect(pushedFiles.trim().split("\n").filter(Boolean)).toEqual([
      "readme.txt",
    ]);

    const stagedFiles = await repoGit.raw(["diff", "--cached", "--name-only"]);
    expect(stagedFiles.trim()).toBe("secret-wip.txt");
  });

  it("aborts without modifying or committing when the readme file has uncommitted changes", async () => {
    const { bareDir, repoDir } = await createTempGitFixture();
    const readmePath = path.join(repoDir, "readme.txt");
    const dirtyContent =
      "=== Test Plugin ===\nTested up to: 6.7\nStable tag: 1.0.0\nDirty edit\n";
    await fs.writeFile(readmePath, dirtyContent, "utf8");

    await handler({ version: "6.8" }, repoDir);

    expect(await fs.readFile(readmePath, "utf8")).toBe(dirtyContent);
    const log = await simpleGit(bareDir).log(["main"]);
    expect(log.total).toBe(1);
  });
});
