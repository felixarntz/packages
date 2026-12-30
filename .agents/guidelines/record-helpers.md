---
fileMatcher:
  - 'packages/*/src/**/*.ts'
  - '!packages/record/**'
---

# Record Helpers

Guidelines for using `@felixarntz/record` instead of redefining record helper functions across packages.

## REC-1: Use `@felixarntz/record` instead of redefining `isRecord` or `createRecord`

- **Severity**: blocker
- **Applies to**: All TypeScript source files under `packages/*/src/**` outside `packages/record`.

Do not define `isRecord` or `createRecord` in any package outside `packages/record`; import them from `@felixarntz/record` instead. Redefining these helpers fragments prototype-pollution protections and type-guard behavior across the monorepo.
