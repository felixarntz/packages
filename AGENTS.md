# NPM Packages Monorepo

This monorepo contains various NPM packages maintained by Felix Arntz, primarily for personal use. It includes CLI tools for AI operations, WordPress plugin management, a digital business card CLI, and shared CLI utilities. The project is structured as a monorepo using pnpm workspaces.

## Workflow Commands

- `pnpm install` — install dependencies
- `pnpm check` - check code style etc.
- `pnpm fix` - auto-fix code style etc.
- `pnpm build` - build all packages
- `pnpm test` - run all tests
- `pnpm typecheck` - run TypeScript checks
- `pnpm konsistent` - run code consistency checks

To run any of these commands for a specific package, use `pnpm --filter <package> <command>`. Examples:

- `pnpm --filter felixarntz test` - Run tests only for the `felixarntz` package
- `pnpm --filter @felixarntz/wp-plugins-cli build` - Build only the `@felixarntz/wp-plugins-cli` package

## Using the CLIs

The `@felixarntz/ai-image-cli` and `@felixarntz/wp-plugins-cli` packages provide CLI tools to run. You can execute the locally built binaries for end-to-end verification of changes:

- `pnpm ai-image` - Invokes the built AI Image CLI
- `pnpm wp-plugins` - Invokes the built WP Plugins CLI

**Important:** If you change the TypeScript source but don't run rebuild the package, your changes won't be reflected when running the respective CLI.

## Package Development Guidelines

These guidelines apply to every individual package in `packages/`.

- Files with exported symbols belong directly into the `src/` directory; files with helper code belong into a `src/util/` subdirectory for simple packages, or for a domain-specific subdirectory for more complex packages.
- A `types.ts` file must ONLY be used if the package provides exported types that are foundational for the overall package's API and do not directly belong to one specific functionality. Types that directly belong to a specific functionality, whether exported from the package or not, must be defined next to the most relevant symbols that use them (e.g. functions or classes).
- Packages must not redefine alternative versions of features or helper functions that another package in this monorepo provides. Many packages in the monorepo provide granular low-level APIs, and those should be used where they apply, across packages.

### Consumer & Adapter Pattern

Every abstraction layer in this monorepo follows this pattern, separating the consumer-facing API from the adapter implementation API, so that DX can be made optimal for both and their compatibility is decoupled from each other.

#### Concrete API & Naming Requirements

- Both the consumer-facing API and the adapter-facing API live in a single package `@felixarntz/<domain>`. Adapter implementations do not live in that same package, but individual packages like `@felixarntz/<domain>-<adapter-name>`.
- The consumer-facing API entrypoint is a function `<domain>()` (for example `blobstore()`). It is exported from the package's main entrypoint. The class that this function returns is also exported.
- The adapter-facing API fully consists of versioned type definitions that include the term "Adapter", e.g. `<Domain>AdapterV1`. They are exported from a separate package entrypoint called `spec` (i.e `@felixarntz/<domain>/spec`).
- The consumer API's entrypoint function always receives an object as sole parameter, with at least an `adapter` property typed using the spec types from the adapter API that can be passed.
- The adapter API mandates only implementing the lowest common denominator of properties and methods that the consumer API requires. The consumer API can offer convenience methods that call the lower-level methods.
- Every concrete implementation of the spec lives in its own package or its own entrypoint. It must export either a `create<Name><Domain>()` function which returns an implementation of the main adapter spec type (or a `Promise` with it), or a constant `<name><Domain>` which holds the implementation. If applicable, both can be exported; in that case the constant must hold the same type that the function would return when called without any arguments.
- If an abstraction layer requires custom error classes, they can be shared between the consumer-facing API and the adapter-facing API. All error classes must exclusively reside and imported from a separate package entrypoint called `errors`.

#### Required Directory Structure

- `spec/`
  - `v<version>/`
    - `<domain>-adapter-v<version>.ts`
    - `index.ts`
  - `index.ts`
- `errors/` _(optional)_
  - `*-error.ts`
  - `index.ts`
- `<domain>.ts`
- `create-<domain>.ts`
- `index.ts`

The directories and other naming and export conventions are enforced via `konsistent`.

#### Adapter Implementation Requirements

- Every adapter implementation must live in its own package `@felixarntz/<domain>-<adapter>`.
- The adapter implementation package must provide a synchronous function `create<Adapter><Domain>()`, and a `const <adapter><Domain>` which simply is the result of that function with its default arguments.
- The adapter implementation package must not export the adapter class itself.
- The adapter implementation package must use the (versioned) spec types from the relevant domain package (from the `spec` entrypoint), never the (unversioned) consumer-facing types from that domain package (except for errors from the `errors` entrypoint).
