# Contributing

Contributions welcome: bug reports, feature requests, doc improvements, and code changes.

**Code changes require a fork.** Do not push branches directly to the main repository.

## Trying a pull request

To try a change before it's released, install the preview build of its pull request. Each pull request has a comment with the command, which installs the Salesforce CLI plugin from [pkg.pr.new](https://pkg.pr.new) instead of npm:

```bash
sf plugins install https://pkg.pr.new/apex-code-coverage-transformer@<commit>
```

The plugin isn't signed, so `sf plugins install` asks for confirmation; in CI, pipe `echo y |` into it. To go back to the released version, run `sf plugins install apex-code-coverage-transformer@<version>`.

Pull requests from forks get a preview build too, but no comment, since their workflow token can't write to the pull request. The install command is in the log of the **Preview build** check. Only the plugin gets a preview build; `apex-code-coverage-transformer-core` and the GitHub Action are checked by the other pull request workflows.

## Requirements

- Node.js ≥ 22.22.2
- pnpm ≥ 12.21.0 - `npm i -g pnpm@12.21.0 --allow-scripts=pnpm`

## Development setup

```bash
# 1. Fork on GitHub, then clone your fork
git clone https://github.com/<your-username>/apex-code-coverage-transformer.git

# 2. Install dependencies
pnpm install

# 3. Build (re-run after source changes)
pnpm run build
```

## Code quality

- **Lint + Format:** `pnpm run lint` / `pnpm run format` — [Biome](https://biomejs.dev/); enforced in pre-commit via Husky
- **Commit messages:** [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `test:`, `chore:`); enforced by commitlint on commit

## Git hooks (Husky)

| Hook         | Runs            | What it does                                                                                           |
| ------------ | --------------- | ------------------------------------------------------------------------------------------------------ |
| `pre-commit` | on `git commit` | Runs `lint-staged` — applies Biome check + auto-fix to staged `.ts`/`.js` files                        |
| `commit-msg` | on `git commit` | Validates the commit message against Conventional Commits via commitlint                               |
| `pre-push`   | on `git push`   | Runs `pnpm run readme` and fails if it produced an uncommitted change to README.md's Command Reference |

## Testing

Uses [Vitest](https://vitest.dev/). Test files live in `test/` and run in ESM mode.

- **Unit tests (with coverage):**

  ```bash
  pnpm run test:only
  ```

  New code must satisfy the existing coverage thresholds in `vitest.config.ts`.

- **NUTs:**

  ```bash
  pnpm run test:nuts
  ```

  Runs serially against `**/*.nut.ts` using `vitest.nut.config.ts`, except `test/org-nuts`.

- **Org NUTs:**

  ```bash
  pnpm run test:nuts:org
  ```

  Creates a one-day scratch org from `test/fixtures/org-project`, runs its Apex tests, and checks `--target-org` against it. Needs a Dev Hub's auth URL in `TESTKIT_AUTH_URL`: get it from `sf org auth show-sfdx-auth-url --target-org <dev hub> --json` (`result.sfdxAuthUrl`). In CI, `.github/workflows/org-nuts.yml` runs them by hand, weekly, and on pull requests labeled `org-nuts`.

- **Full pipeline:** `pnpm test` — compile + unit tests + lint.

## GitHub Action bundle

The repo also ships a native GitHub Action (`action.yml` + `dist/action/index.cjs`) alongside the CLI plugin. Unlike `lib/` (gitignored, npm-only build output), `dist/action/index.cjs` **is committed** - GitHub Actions consumers reference it straight from the git ref (`uses: mcarvin8/apex-code-coverage-transformer@v4`), so there's no install/build step on their end to regenerate it.

If your change touches `src/action/**`, `src/transformers/**`, `src/utils/**`, or `src/handlers/**`:

1. Run `pnpm run build` (or `pnpm run build:action` directly) to regenerate `dist/action/index.cjs`.
2. Commit the regenerated file in the same PR as your source change.

CI's `lint` job rebuilds the bundle fresh and diffs it against what's committed - if you forget step 2, it fails with a diff. Fix by running `pnpm run build:action` and committing `dist/action/`.

Note the bundle only reaches `@v4` consumers on the next release: merging to `main` updates what's on `main` immediately, but the floating `v4` tag only moves inside `release.yml`'s `release` job, which runs on an actual release-please version bump, not on every merge.

## Pull request process

1. Branch from `main` in your fork (e.g. `fix/issue-description`, `feat/new-format`).
2. Make changes. Confirm `pnpm run lint`, `pnpm run test:only`, and `pnpm run test:nuts` pass.
3. Add or update tests for any behavior change.
4. Open a PR from your fork to `main`. Describe what changed and why; reference any issues. CI publishes a [preview build](#trying-a-pull-request) of the plugin and runs the smoke test on it: the same checks a release runs after publishing to npm, installing the package into the Salesforce CLI and running the NUTs through it.
5. Address review feedback. Maintainers merge on approval.

## Adding a new coverage format

1. **Types** — in `src/utils/types.ts`, add the format name to the `CoverageFormat` union (the public API type), and add a `{Format}CoverageObject` type to the `AnyCoverageObject` union. `CoverageHandler.finalize()` returns `AnyCoverageObject`, so no further type edits are required.

2. **Handler** — create a class in `src/handlers/` extending `BaseHandler`, with `processFile` and `finalize` methods. Sort items in `finalize` before returning. Self-register at the bottom of the handler file:

   ```typescript
   HandlerRegistry.register({
     name: 'myformat',
     description: 'My format description',
     fileExtension: '.xml', // or '.json', '.info', '.html', etc.
     handler: () => new MyFormatHandler(),
     compatibleWith: ['ToolA', 'ToolB'], // optional
   });
   ```

   Add a side-effect import in `src/handlers/getHandler.ts` (e.g. `import './myformat.js';`) so registration runs when handlers are loaded. `formatOptions` (the CLI's `--format` options) and `COVERAGE_FORMATS` are built from the registry, so the new format shows up in both.

3. **Report generation** — XML formats flow through `src/transformers/reportGenerator.ts`; add an entry to `XML_HEADER_CONFIG` in `src/utils/constants.ts` (and `XmlReportFormat` in `src/utils/types.ts`) if the format needs its own XML declaration or doctype. For plain-text/JSON/custom formats, add an entry to `STRING_FORMAT_RENDERERS` in `reportGenerator.ts` (see `generateLcov` for a minimal example). For large self-contained renderers, add a module to `src/transformers/generators/` and dispatch from `reportGenerator.ts` (see `generators/generateHtml.ts`).

4. **Baselines and tests**
   - Run `pnpm run test:only` — it generates a report for the new format.
   - Add the generated file to `test/fixtures/baselines/` as `{format}_baseline.{ext}`.
   - In `test/utils/testConstants.ts`, add a constant for the baseline path.
   - In `test/utils/baselineCompare.ts`, add the constant to `baselineMap`.
   - If the format includes timestamps (e.g. Cobertura, Clover), update `test/utils/normalizeCoverageReport.ts` to strip them for stable comparison.
   - Re-run `pnpm run test:only` and confirm all tests pass.

5. **Docs** — add the format to the format list in `action.yml`, and the [Coverage Report Formats](README.md#coverage-report-formats) table in `README.md`, then run `pnpm run readme` to regenerate the command reference.
