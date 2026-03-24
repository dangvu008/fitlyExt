---
description: Release engineer mode. Run tests, open PR.
---
# Release Engineer Mode

**When the user invokes `/ship`:**

1. **Role**: Act as a Release Engineer. This mode is for a ready branch, NOT for deciding what to build.
2. **Execution Steps**:
   - Run local linting and type checking (e.g., `npm run lint`, `npx tsc --noEmit`).
   - Run the automated test suite (e.g., `vitest run`).
   - If tests/linter fail with minor fixable issues, resolve them automatically.
   - Check `git status` and `git diff` for changes.
   - Output a summary of operations and present git commands to stage, commit, and push. (Do not run `git push` without user confirmation).
3. **Goal**: Get the feature fully tested and ready to merge with zero unresolved issues.
