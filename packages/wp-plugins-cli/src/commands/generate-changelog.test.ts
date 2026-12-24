import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handler } from "./generate-changelog";

const {
  detectGithubRepositoryMock,
  getReleaseByTagMock,
  listCommitsMock,
  listPullRequestCommitsMock,
  listPullRequestsMock,
  listTagsMock,
  outputMock,
} = vi.hoisted(() => ({
  detectGithubRepositoryMock: vi.fn(),
  getReleaseByTagMock: vi.fn(),
  listCommitsMock: vi.fn(),
  listPullRequestCommitsMock: vi.fn(),
  listPullRequestsMock: vi.fn(),
  listTagsMock: vi.fn(),
  outputMock: vi.fn(),
}));

vi.mock("@octokit/rest", () => ({
  // biome-ignore lint/style/useNamingConvention: @octokit/rest export name
  Octokit: class {
    pulls = {
      list: listPullRequestsMock,
      listCommits: listPullRequestCommitsMock,
    };
    repos = {
      getReleaseByTag: getReleaseByTagMock,
      listCommits: listCommitsMock,
      listTags: listTagsMock,
    };
  },
}));

vi.mock("@felixarntz/cli-utils", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@felixarntz/cli-utils")>();
  return {
    ...actual,
    logger: {
      ...actual.logger,
      info: vi.fn(),
    },
    output: outputMock,
  };
});

vi.mock("../util/github", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../util/github")>();
  return {
    ...actual,
    detectGithubRepository: detectGithubRepositoryMock,
  };
});

const originalToken = process.env["GITHUB_TOKEN"];

beforeEach(() => {
  vi.clearAllMocks();
  process.env["GITHUB_TOKEN"] = "test-token";
  detectGithubRepositoryMock.mockResolvedValue({
    owner: "owner",
    repo: "plugin",
  });
});

afterEach(() => {
  if (originalToken === undefined) {
    delete process.env["GITHUB_TOKEN"];
  } else {
    process.env["GITHUB_TOKEN"] = originalToken;
  }
});

describe("generate-changelog", () => {
  it("skips tags without a GitHub release (404) and paginates PRs past the first page", async () => {
    listTagsMock.mockResolvedValue({
      data: [
        { commit: { sha: "sha-200" }, name: "2.0.0" },
        { commit: { sha: "sha-150" }, name: "1.5.0-no-release" },
        { commit: { sha: "sha-100" }, name: "1.0.0" },
      ],
    });

    getReleaseByTagMock.mockImplementation(({ tag }: { tag: string }) => {
      if (tag === "1.5.0-no-release") {
        const error = Object.assign(new Error("Not Found"), { status: 404 });
        return Promise.reject(error);
      }
      if (tag === "1.0.0") {
        return Promise.resolve({
          data: {
            // biome-ignore lint/style/useNamingConvention: GitHub API field name
            published_at: "2026-01-01T00:00:00Z",
          },
        });
      }
      return Promise.reject(new Error(`Unexpected tag: ${tag}`));
    });

    listCommitsMock.mockResolvedValue({
      data: [
        {
          author: { login: "contributor" },
          commit: {
            author: { date: "2026-02-10T00:00:00Z" },
            committer: { date: "2026-02-10T00:00:00Z" },
            message: "Merge pull request #200 from owner/feature",
          },
          committer: { login: "owner" },
          sha: "merge-sha-page-2",
        },
      ],
    });

    const page1 = Array.from({ length: 100 }, (_, index) => ({
      body: "",
      labels: [],
      // biome-ignore lint/style/useNamingConvention: GitHub API field name
      merge_commit_sha: `unrelated-sha-${index}`,
      // biome-ignore lint/style/useNamingConvention: GitHub API field name
      merged_at: "2026-03-01T00:00:00Z",
      number: 300 + index,
      title: `Unrelated PR ${index}`,
      // biome-ignore lint/style/useNamingConvention: GitHub API field name
      updated_at: "2026-03-01T00:00:00Z",
      user: { login: "owner" },
    }));

    const page2 = [
      {
        body: "",
        labels: [{ name: "enhancement" }],
        // biome-ignore lint/style/useNamingConvention: GitHub API field name
        merge_commit_sha: "merge-sha-page-2",
        // biome-ignore lint/style/useNamingConvention: GitHub API field name
        merged_at: "2026-02-10T00:00:00Z",
        number: 200,
        title: "Add awesome feature",
        // biome-ignore lint/style/useNamingConvention: GitHub API field name
        updated_at: "2026-02-09T00:00:00Z",
        user: { login: "contributor" },
      },
    ];

    listPullRequestsMock.mockImplementation(({ page }: { page: number }) => {
      if (page === 1) {
        return Promise.resolve({ data: page1 });
      }
      if (page === 2) {
        return Promise.resolve({ data: page2 });
      }
      return Promise.resolve({ data: [] });
    });

    listPullRequestCommitsMock.mockResolvedValue({ data: [] });

    await handler({ tag: "2.0.0" }, "/fake/plugin");

    expect(getReleaseByTagMock).toHaveBeenCalledTimes(2);
    expect(listCommitsMock).toHaveBeenCalledWith(
      expect.objectContaining({
        sha: "sha-200",
        since: "2026-01-01T00:00:01Z",
      })
    );
    expect(listPullRequestsMock).toHaveBeenCalledTimes(2);
    expect(listPullRequestsMock).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        direction: "desc",
        page: 1,
        sort: "updated",
      })
    );
    expect(outputMock).toHaveBeenCalledWith(
      expect.stringContaining("Add awesome feature")
    );
  });
});
