---
name: add-format
description: Add or change a coverage report format in apex-code-coverage-transformer. Use when creating a new output format (a new handler), changing what an existing format writes, or adding a flag or API option that affects report output.
---

# Adding a coverage format

CONTRIBUTING.md ("Adding a new coverage format") has the human-facing version of these steps. When a rule here changes, update it there too.

Every format is one handler in `src/handlers`. Handlers never read coverage JSON or the file system: the transformers resolve each file to a path, a name, and line hits (`{ "12": 1, "13": 0 }`), and pass them to `processFile`.

1. **Types** (`src/utils/types.ts`): add the name to the `CoverageFormat` union, which is public API, and a `{Format}CoverageObject` type to the `AnyCoverageObject` union.
2. **Handler** (`src/handlers/<format>.ts`): extend `BaseHandler`, implement `processFile(filePath, fileName, lines, sourceContent?)` and `finalize()`. Sort in `finalize` (`this.sortByPath`) so output doesn't depend on input order. Self-register at the bottom with `HandlerRegistry.register({ name, description, fileExtension, handler, compatibleWith })`, and add a side-effect import to `src/handlers/getHandler.ts`. `formatOptions` (the `--format` options) and `COVERAGE_FORMATS` are built from the registry.
3. **Rendering** (`src/transformers/reportGenerator.ts`): XML objects go through `XmlBuilder`; add an `XML_HEADER_CONFIG` entry in `src/utils/constants.ts` (and `XmlReportFormat`) for a custom declaration or doctype. Text or JSON formats need an entry in `STRING_FORMAT_RENDERERS`; put a large renderer in `src/transformers/generators/`.
4. **Tests**:
   - a handler unit test in `test/units/<format>Handler.test.ts`;
   - a baseline in `test/fixtures/baselines/<format>_baseline.<ext>`, with its path in `test/utils/testConstants.ts` and `baselineMap` in `test/utils/baselineCompare.ts`;
   - timestamp stripping in `test/utils/normalizeCoverageReport.ts` if the format writes one.
5. **Docs**: the format list in `action.yml`, the "Coverage Report Formats" table in `README.md`, then `pnpm run readme`.
6. Rebuild the Action bundle (`pnpm run build:action`), run the `verify` skill, then commit with the `commit` skill (`feat(<format>): ...`).

## Rules to keep

- Only line coverage exists: Salesforce reports no branch or method coverage, so formats that need them write zeros or one method per class. Don't invent data.
- Apex hit counts are passed through as Salesforce reports them; line coverage inputs are normalized to 1 or 0. Summaries count a line as covered when its hit count is 1 (`countLines` in `src/transformers/coverageProcessor.ts`), so follow the same rule in a handler.
- Paths are repo-relative with forward slashes. Don't make them absolute: coverage tools resolve them from the repo root.
- `src/index.ts` exports are semver-stable and ship in the dependency-free core package, so `src/handlers`, `src/transformers`, and `src/utils` must import nothing but Node.js built-ins (`scripts/verify-core-package.mjs` checks this on `pnpm run build:core`).
- Existing report output is a contract with users' CI: changing it for an existing format is a `fix` at minimum and needs the baseline updated in the same commit; a change in shape is breaking (`feat!`).
