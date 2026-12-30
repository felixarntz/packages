# @felixarntz/gv

CLI and verifier API for managing repository-scoped guidelines and their deterministic verifiers.

## Concepts

- **Guidelines** (`.agents/guidelines/<name>.md`) are domain-scoped Markdown documents that define durable rules for specific sets of files in a repository. Each guideline declares a `fileMatcher` glob list in YAML frontmatter, one H1 title, and H2 rule sections with stable, unique IDs (such as `## GV-1: ...`).
- **Verifiers** (`.agents/verifiers/<name>.ts`) are executable TypeScript scripts that deterministically check one or more rules from their matching guideline.
- **Relationship between guidelines and verifiers**:
  - A guideline **can** have at most one verifier, matched 1:1 by basename (`.agents/guidelines/<name>.md` <-> `.agents/verifiers/<name>.ts`).
  - A verifier **must** belong to a guideline of the same basename. Orphan verifiers without a matching guideline are invalid.
  - Verifiers are not expected to check judgment-based rules. A failing verifier is deterministic proof of a guideline violation, whereas a passing verifier is not proof that every requirement in the guideline is satisfied.

## Directory Layout

```text
.agents/
├── guidelines/
│   ├── _TEMPLATE.md
│   ├── guidelines-and-verifiers.md
│   └── <name>.md
└── verifiers/
    ├── guidelines-and-verifiers.ts
    └── <name>.ts
```

- `_TEMPLATE.md` is a starter template and is ignored during discovery and listing.
- Test files (`*.test.*`, `*.test-d.*`, `*.spec.*`) are always excluded from `fileMatcher` matching.

## Setup

Install as a dev dependency:

```bash
npm i -D @felixarntz/gv
```

Scaffold `.agents/guidelines/` and `.agents/verifiers/` in your repository:

```bash
npm exec -- gv init
```

`gv init` is idempotent: it creates missing directories and starter files (`_TEMPLATE.md`, `guidelines-and-verifiers.md`, and `guidelines-and-verifiers.ts`) while leaving any existing files untouched.

## CLI Reference

### `gv init`

Scaffolds `.agents/guidelines/` and `.agents/verifiers/` with the guideline template and the self-checking `guidelines-and-verifiers` guideline and verifier, and adds a `"gv": "gv"` script to the repository's `package.json`.

### `gv hooks add --files <path>...`

Adds a `Stop` hook running `gv verifiers run --modified` (adapted automatically to `pnpm`, `bun`, or `npm`) to one or more JSON agent hook files:

```bash
npm exec -- gv hooks add --files .claude/settings.json --files .codex/hooks.json
```

Creates missing files (and parent directories), preserves all existing keys and hooks in existing files, and skips files that already contain the hook.

### `gv guidelines list [--json]`

Lists all guidelines in `.agents/guidelines/` (excluding `_TEMPLATE.md`) with their H1 titles and `fileMatcher` patterns. Pass `--json` for machine-readable output.

### `gv guidelines discover [--paths <path>]... [--staged] [--modified]`

Prints the guideline files whose `fileMatcher` matches the selected files. Exactly one selection mode is required:

- `--paths <path>`: repository-relative file or directory path (repeatable, e.g. `--paths src/a.ts --paths packages/app`).
- `--staged`: files staged in git.
- `--modified`: staged, unstaged, and untracked non-ignored files in git.

Set `QUIET=true` to suppress standard output.

### `gv verifiers list [--json]`

Lists all verifiers in `.agents/verifiers/` along with their matching guideline's title, path, and `fileMatcher`. Exits with an error if any verifier lacks a matching guideline. Pass `--json` for machine-readable output.

### `gv verifiers run [--paths <path>]... [--staged] [--modified]`

Runs all verifiers whose matching guideline applies to the selected files.

- If no selection flag is provided, checks all tracked and non-ignored untracked repository files.
- Selection flags (`--paths`, `--staged`, `--modified`) are mutually exclusive.
- Verifiers run sequentially using the current Node.js executable (`process.execPath`), passing matched files via `--file <path>`.

**Exit codes:**
- `0`: all applicable verifiers passed (or none applied).
- `1`: a runtime or configuration error occurred.
- `2`: one or more guideline violations were reported.

## Writing a Guideline

Copy `.agents/guidelines/_TEMPLATE.md` to `.agents/guidelines/<name>.md`:

```markdown
---
fileMatcher:
  - 'src/**/*.ts'
  - '!src/generated/**'
---

# Example Guidelines

One-line summary of what this guideline covers.

## EX-1: Imperative rule title

- **Severity**: blocker
- **Applies to**: optional narrower scope
- **Sources**: links to PRs, issues, or docs

State the durable requirement and why violating it matters.
```

Rules:
- `fileMatcher` must be a YAML list of repository-relative globs. Negated patterns (`!pattern`) always override positive patterns.
- Use one uppercase acronym per guideline across the repository, with distinct positive integers (`EX-1`, `EX-2`, ...).

## Writing a Verifier (`@felixarntz/gv/api`)

Create `.agents/verifiers/<name>.ts` matching `.agents/guidelines/<name>.md` and import from `@felixarntz/gv/api`:

```ts
#!/usr/bin/env node

import { readTextFile, runVerifier } from "@felixarntz/gv/api";

await runVerifier(async ({ files, reportViolation }) => {
  for (const file of files) {
    const content = await readTextFile(file);
    if (content.includes("TODO_FORBIDDEN")) {
      reportViolation({ file, violationCode: "EX-1" });
    }
  }
});
```

### `@felixarntz/gv/api` Exports

- `runVerifier(callback)`: loads the matching guideline (inferred from the verifier script's basename), validates `--file` inputs (or globs `fileMatcher` when invoked directly with no `--file` args), validates every reported `violationCode` against the guideline's H2 rule headings, prints formatted results, and sets `process.exitCode` (`0`, `1`, or `2`). Callback receives `{ files, projectRoot, reportViolation }`.
- `FileVerifierViolation`: `{ file: string; violationCode: string }`.
- `getProjectRoot()`: returns the git repository top-level directory, or `process.cwd()` outside git.
- `fileExists(filePath)`: checks whether a project-relative file exists.
- `readTextFile(filePath)`: reads a UTF-8 project-relative file.
- `getGuidelineFile()`: returns `.agents/guidelines/<name>.md` for the running verifier.
- `getVerifierFile()`: returns `.agents/verifiers/<name>.ts` for the running verifier.
- `logMessage(...args)`: logs to `stdout` unless `QUIET=true`.
- `logError(...args)`: logs to `stderr`.

## Agent Workflow

Add a section like this to your repository's `AGENTS.md`:

```markdown
## Guidelines and Verifiers

Domain-scoped guideline files live in `.agents/guidelines`. Before or while making changes, run `npm exec -- gv guidelines discover --modified` to see which guidelines apply to your changes.

Matching deterministic verifier scripts live in `.agents/verifiers`. Run `npm exec -- gv verifiers run --modified` to verify your changes against all applicable verifiers.
```
