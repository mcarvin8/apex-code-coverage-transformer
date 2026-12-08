---
name: verify
description: Build, lint, and test apex-code-coverage-transformer. Use before committing, before opening a PR, after changing src/ or test/, or when asked to run the tests, check coverage, update baselines, rebuild the GitHub Action bundle, or run mutation testing.
---

# Verifying changes

CONTRIBUTING.md has the human-facing version of these steps. When a rule here changes, update it there too.

Uses pnpm (not npm or yarn), Biome (not ESLint/Prettier), and Vitest (not Mocha/nyc). Scripts run through wireit, which caches results.

| Command                              | What it does                                                             |
| ------------------------------------ | ------------------------------------------------------------------------ |
| `pnpm run build`                     | `tsc` compile, `biome check`, the Action bundle, and the core package    |
| `pnpm test`                          | Type-checks tests, runs Vitest with coverage, lints                      |
| `pnpm run test:only`                 | Vitest with coverage only                                                |
| `pnpm run lint:dependencies`         | knip: unused files, exports, dependencies                                |
| `pnpm run lint:engine`               | Checks dependencies' Node.js engines against `package.json`              |
| `pnpm run format`                    | Biome format `src`, `test`, `README.md`, `CONTRIBUTING.md`               |
| `pnpm run test:nuts`                 | NUTs through the CLI (`*.nut.ts`), compared to `test/fixtures/baselines` |
| `pnpm run test:nuts:org`             | `test/org-nuts` against a new scratch org; needs `TESTKIT_AUTH_URL`      |
| `pnpm run test:mutation:incremental` | Stryker on `src` files changed vs `origin/main` (see below)              |
| `pnpm run readme`                    | Regenerate the README command reference                                  |

Coverage thresholds (in `vitest.config.ts`): 95% on lines, statements, branches, and functions. CI fails below them.

Run Biome on the paths you changed (`pnpm exec biome check --write src test`), not on `.`: a repo-wide `--write` also reformats workflows, `action.yml`, and `dist/`.

## GitHub Action bundle

`dist/action/index.cjs` is committed, because Action users run it straight from the git ref. After changing anything under `src/action`, `src/transformers`, `src/utils`, or `src/handlers`, run `pnpm run build:action` and commit the result. CI's Lint job rebuilds it and fails on any diff.

## Mutation testing

Stryker doesn't support TypeScript 7 yet, so CI pins TypeScript 6 for the run. Do the same locally, and restore the files afterwards so the pin is never committed:

```bash
pnpm add --save-dev typescript@6.0.3
MUTATION_BASE_BRANCH=origin/main pnpm run test:mutation:incremental
git checkout -- package.json pnpm-lock.yaml && pnpm install --frozen-lockfile
```

- Only files git tracks are mutated: commit new source files before running it.
- The report is in `reports/mutation/` (`mutation-testing-report.json` lists each surviving mutant). The dashboard upload error locally is expected; it needs a CI secret.
- Stryker runs tests in worker threads, where `process.chdir()` throws. Mock `process.cwd()` instead.
- `stryker.config.json` loads the vitest runner by path, because pnpm's layout hides it from Stryker's `@stryker-mutator/*` lookup. Keep that path in sync if the runner package moves its entry file.

## Packaging

`npm pack` (and the preview build) run `prepack`: `oclif manifest && oclif readme`. wireit skips it when its inputs haven't changed since the last run, and `postpack` deletes `oclif.manifest.json`, so a second local pack can be missing the manifest. Delete `.wireit` first to pack the way CI does.

## Windows gotcha

Run Vitest from a path with an upper-case drive letter (`C:\...`). From `c:\...`, Vitest loads two copies of itself and every file fails with `TypeError: Cannot read properties of undefined (reading 'config')`. In PowerShell: `Set-Location 'C:\Users\...\apex-code-coverage-transformer'` first.

## Test layout

- `test/units/*.test.ts`: unit tests for handlers, transformers, utils, the API (`api.test.ts`), and the Action (`action.test.ts`).
- `test/commands/acc-transformer/`: command tests (`transform.test.ts`) and NUTs (`transform.nut.ts`).
- `test/org-nuts/`: NUTs for `--target-org`, which deploy `test/fixtures/org-project` to a scratch org.
- `test/fixtures/inputs`: deploy and test coverage JSON. `test/fixtures/samples`: the Apex files they point to. `test/fixtures/baselines`: expected output per format.
- `test/utils/`: baseline comparison, timestamp normalization, and setup/cleanup helpers.
