# apex-code-coverage-transformer

[![NPM](https://img.shields.io/npm/v/apex-code-coverage-transformer.svg?label=apex-code-coverage-transformer)](https://www.npmjs.com/package/apex-code-coverage-transformer)
[![Downloads/week](https://img.shields.io/npm/dw/apex-code-coverage-transformer.svg)](https://npmjs.org/package/apex-code-coverage-transformer)
[![GitHub Marketplace](https://img.shields.io/badge/marketplace-apex--code--coverage--transformer-blue?logo=github)](https://github.com/marketplace/actions/apex-code-coverage-transformer)
[![License](https://img.shields.io/badge/License-MIT-yellow.svg)](https://raw.githubusercontent.com/mcarvin8/apex-code-coverage-transformer/main/LICENSE.md)
[![codecov](https://codecov.io/gh/mcarvin8/apex-code-coverage-transformer/graph/badge.svg?token=4IQ4NWTPQZ)](https://codecov.io/gh/mcarvin8/apex-code-coverage-transformer)
[![Mutation testing badge](https://img.shields.io/endpoint?style=flat&url=https%3A%2F%2Fbadge-api.stryker-mutator.io%2Fgithub.com%2Fmcarvin8%2Fapex-code-coverage-transformer%2Fmain)](https://dashboard.stryker-mutator.io/reports/github.com/mcarvin8/apex-code-coverage-transformer/main)

Transforms (and optionally merges) Apex code coverage from Salesforce deployments, test runs, or an org into reports used by SonarQube, Codecov, GitHub, GitLab, Azure DevOps, Bitbucket, and other tools, keeping coverage visible across pull requests, CI/CD pipelines, and code quality platforms.

**Website: <https://mcarvin8.github.io/apex-code-coverage-transformer/>**: [integrations](https://mcarvin8.github.io/apex-code-coverage-transformer/integrations/) for SonarQube, Codecov, GitHub, GitLab and Azure DevOps, [report formats](https://mcarvin8.github.io/apex-code-coverage-transformer/formats/) and [hooks](https://mcarvin8.github.io/apex-code-coverage-transformer/hooks/).

> [!WARNING]
> **v4 breaking change:** v3 and earlier automatically re-numbered deploy command coverage lines that Salesforce reported beyond the end of a file. Salesforce fixed this bug server-side in Winter '27 (API v68.0), regardless of the `--api-version` used on the deploy, so v4 removes the re-numbering and passes deploy coverage lines through exactly as reported. Test-command coverage is unaffected. See [Troubleshooting](#troubleshooting) for details.

> [!WARNING]
> **v5 breaking changes:**
>
> - The Salesforce CLI plugin requires Node.js 22.22.2 or later. `apex-code-coverage-transformer-core` still supports Node.js 22.19.
> - With sfdx-hardis, the [hook](#automatic-transformation-hook) now runs through [sfdx-hardis events](#sfdx-hardis-events), which need sfdx-hardis 8.25.0 or later. With an older sfdx-hardis, upgrade it or run `sf acc-transformer transform` after the sfdx-hardis command.

> [!NOTE]
> This plugin reads **Apex** coverage from Salesforce CLI coverage JSON or straight from an org. To measure Flow test coverage, see [sf-flow-coverage](https://github.com/mcarvin8/sf-flow-coverage). To put Flow (or any other line) coverage in the same report as Apex, see [Combining Apex and other coverage](#combining-apex-and-other-coverage).

<details>
  <summary>Table of Contents</summary>

- [Prerequisites](#prerequisites)
- [Install](#install)
- [GitHub Action](#github-action)
- [Quick Start](#quick-start)
- [Usage](#usage)
- [Command Reference](#command-reference)
- [Coverage Report Formats](#coverage-report-formats)
- [CI/CD Integration](#cicd-integration)
- [Automatic Transformation (Hook)](#automatic-transformation-hook)
- [Programmatic Usage](#programmatic-usage)
- [Troubleshooting](#troubleshooting)
- [Questions or Issues?](#questions-or-issues)
- [License](#license)

</details>

## Prerequisites

- [Salesforce CLI](https://developer.salesforce.com/tools/sfdxcli) (`sf`) installed
- Node.js 22.22.2 or later (`apex-code-coverage-transformer-core` alone needs 22.19 or later)
- A Salesforce DX project with `sfdx-project.json` and package directories
- Use only the **json** coverage formatter from the Salesforce CLI; other formatters are not supported

## Install

```bash
sf plugins install apex-code-coverage-transformer@latest
```

## GitHub Action

For GitHub Actions, this is also available as a [native Action](https://github.com/marketplace/actions/apex-code-coverage-transformer) - no `sf` CLI or plugin install required:

```yaml
- name: Transform Coverage
  uses: mcarvin8/apex-code-coverage-transformer@v5
  with:
    coverage-json: coverage/test-result-codecoverage.json
    output-report: coverage.xml
    format: sonar
```

It still needs the checkout to contain `sfdx-project.json` (same as the CLI's [Prerequisites](#prerequisites) above) - use `actions/checkout` first. See [GitHub Action inputs and outputs](#github-action-inputs-and-outputs) under CI/CD Integration for the full input/output reference and more examples.

## Quick Start

1. **Generate Apex code coverage (JSON)**

   From tests:

   ```bash
   sf apex run test --code-coverage --output-dir "coverage"
   # Creates code coverage file here: coverage/test-result-codecoverage.json
   ```

   From deploy/validate:

   ```bash
   sf project deploy start --coverage-formatters json --results-dir "coverage"
   # Creates code coverage file here: coverage/coverage/coverage.json
   ```

   Or skip this step and read coverage from an org you've run Apex tests in, with `--target-org` instead of `-j` (see [From an org](#generating-coverage)).

2. **Transform to your target format**

   ```bash
   # SonarQube
   sf acc-transformer transform -j "coverage/test-result-codecoverage.json" -r "coverage.xml" -f "sonar"

   # Codecov (Cobertura)
   sf acc-transformer transform -j "coverage/test-result-codecoverage.json" -r "coverage.xml" -f "cobertura"

   # Multiple formats at once
   sf acc-transformer transform -j "coverage/test-result-codecoverage.json" -f "sonar" -f "cobertura" -f "jacoco"

   # Merge multiple coverage JSONs of the same type (e.g. two deploy runs)
   sf acc-transformer transform -j "coverage/coverage/coverage.json" -j "coverage2/coverage/coverage.json" -r "coverage.xml" -f "sonar"
   ```

3. **Upload to your tool** — see [CI/CD Integration](#cicd-integration).

## Usage

This plugin is for Salesforce DX projects (`sfdx-project.json`). Salesforce reports coverage by Apex class name (e.g. `no-map/AccountTriggerHandler`) rather than file path — this plugin maps those names to actual paths in your package directories and only includes files that exist there. Deploy and test coverage use different JSON structures; this plugin normalizes both. Apex from managed or unlocked packages (not in your repo) is excluded and reported with a [warning](#troubleshooting).

To run transformation automatically after deploy or test commands, use the [Hook](#automatic-transformation-hook).

> **Tip — diff-scoped coverage on PRs.** The Salesforce CLI already scopes `sf project deploy validate`/`start` coverage to whatever is in the deployed manifest. If your PR pipeline builds a manifest from the git diff (for example with [sfdx-git-delta](https://github.com/scolladon/sfdx-git-delta)) and then runs `sf project deploy validate --coverage-formatters json --manifest <delta>`, the resulting coverage JSON only contains the changed Apex. Running this plugin against that JSON gives you per-PR coverage with no extra flags — the diff scoping happens upstream in the deployment, not here.

> **Important:** If the generated `package.xml` only contains Apex test classes, the Salesforce CLI deploy coverage report will be empty. The deploy manifest must include actual Apex classes or triggers under test for the CLI to return coverage data in the JSON output.

### Generating coverage

**Deploy/validate** — coverage path: `coverage/coverage/coverage.json`

```bash
sf project deploy [start|validate|report|resume] --coverage-formatters json --results-dir "coverage"
```

**Run tests** — coverage path: `coverage/test-result-codecoverage.json`

```bash
sf apex run test --code-coverage --output-dir "coverage"
sf apex get test --test-run-id <id> --code-coverage --output-dir "coverage"
```

**SFDX Hardis** — coverage path: `hardis-report/apex-coverage-results.json`

Works with [sfdx-hardis](https://github.com/hardisgroupcom/sfdx-hardis) 8.25.0 or later: the plugin picks up the coverage automatically through [sfdx-hardis events](#sfdx-hardis-events) and posts a coverage summary on the Pull Request.

- `sf hardis project deploy smart|start|validate|quick`
- `sf hardis org test apex`

**From an org** — no coverage JSON

```bash
sf acc-transformer transform --target-org "my-sandbox" -r "coverage.xml" -f "sonar"
```

`--target-org` reads the org's aggregate Apex coverage (`ApexCodeCoverageAggregate`) through the Tooling API and maps each class and trigger to its file in your package directories, as with coverage JSON. Use it after running Apex tests in a sandbox or scratch org, for example in a nightly job, or after running tests from Developer Console or VS Code.

- Aggregate coverage combines every Apex test run in the org since its coverage was last cleared, so it can include runs other than your latest one.
- Test runs during a deployment don't update it. For deploy or validate coverage, use the JSON the deploy command writes.
- Pass the org with `--target-org` (or `-o`) each time: the plugin doesn't fall back to your default org, so `--coverage-json` keeps working when a default org is set. Use either `--target-org` or `--coverage-json`, not both.
- The GitHub Action reads coverage JSON only.

### Combining Apex and other coverage

Salesforce reports Flow coverage separately from Apex coverage. To get one report, with one Markdown PR comment, one set of annotations, and one `--min-coverage` check, pass line coverage JSON with `-j` next to your Apex coverage JSON:

```json
{
  "files": [
    {
      "path": "force-app/main/default/flows/Close_Cases.flow-meta.xml",
      "lines": { "12": 1, "18": 1, "30": 0 }
    }
  ]
}
```

```bash
sf acc-transformer transform \
  -j "coverage/test-result-codecoverage.json" \
  -j "coverage/flow-coverage.json" \
  -r "coverage.md" -f "markdown" \
  --label "Apex and Flow"
```

- **`path`** is relative to the project root (the folder with `sfdx-project.json`). Each file also takes an optional `name`, which defaults to the file name up to its first dot.
- **`lines`** maps line numbers to hit counts. A count above 0 is covered, 0 is uncovered, and lines left out aren't coverable.
- **Combining inputs:** a line coverage file can be added to deploy or test Apex coverage, or used on its own. Apex inputs must still all come from the same command. A file listed in more than one input has its covered lines unioned.
- **Filtering:** `--exclude-pattern` applies to these files too, and `--ignore-package-directory` drops files whose path is under that directory.
- **Label:** with line coverage in the inputs, the Markdown heading is "Code Coverage Report" and annotations say "Uncovered line". Set `--label` (the `label` input in the GitHub Action) to name it, for example "Apex and Flow".

## Command Reference

<!-- biome-ignore format: oclif readme writes this list with `*` bullets -->
<!-- commands -->
* [`sf acc-transformer transform`](#sf-acc-transformer-transform)

## `sf acc-transformer transform`

Transform Salesforce Apex code coverage from deployments, test runs, or an org into reports for SonarQube, SonarCloud, GitHub, GitLab, Azure, Bitbucket, and other tools.

```
USAGE
  $ sf acc-transformer transform -r <value> [--json] [--flags-dir <value>] [-j <value>...] [-o <value>] [--api-version <value>]
    [-f clover|cobertura|github-actions|html|jacoco|json|json-summary|lcovonly|markdown|opencover|simplecov|sonar...]
    [-i <value>...] [--min-coverage <value>] [--max-annotations <value>] [-e <value>...] [--label <value>]

FLAGS
  -e, --exclude-pattern=<value>...           Glob pattern for file paths to exclude from the coverage report. Matched
                                             against the relative path from the repo root (e.g.
                                             force-app/main/default/classes/MyClass.cls). Repeat the flag for multiple
                                             patterns.
  -f, --format=<option>...                   Output format for the coverage report.
                                             <options: clover|cobertura|github-actions|html|jacoco|json|json-summary|lco
                                             vonly|markdown|opencover|simplecov|sonar>
  -i, --ignore-package-directory=<value>...  Ignore a package directory when looking for matching files in the coverage
                                             report.
  -j, --coverage-json=<value>...             Path to a code coverage JSON file from the Salesforce CLI deploy or test
                                             command, or a line coverage JSON file such as Flow coverage. Repeat the
                                             flag to merge multiple files.
  -o, --target-org=<value>                   Org to read aggregate Apex coverage from, instead of coverage JSON.
  -r, --output-report=<value>                (required) [default: coverage.xml] Path to the code coverage file that will
                                             be created by this plugin.
      --api-version=<value>                  Override the api version used for api requests made by this command
      --label=<value>                        Name of the coverage in the markdown heading and github-actions annotation
                                             titles.
      --max-annotations=<value>              [default: 50] Maximum number of GitHub Actions ::warning annotations to
                                             emit when using --format github-actions. Defaults to 50. Annotations beyond
                                             this limit are summarised in a ::notice line.
      --min-coverage=<value>                 Minimum required line coverage percentage (0–100). The command exits with
                                             an error if overall coverage is below this threshold. Reports are still
                                             written before the check.

GLOBAL FLAGS
  --flags-dir=<value>  Import flag values from a directory.
  --json               Format output as json.

DESCRIPTION
  Transform Salesforce Apex code coverage from deployments, test runs, or an org into reports for SonarQube, SonarCloud,
  GitHub, GitLab, Azure, Bitbucket, and other tools.

  Transform Salesforce Apex code coverage from deployments, test runs, or an org into reports for SonarQube, SonarCloud,
  GitHub, GitLab, Azure, Bitbucket, and other tools. With --target-org, read the org's aggregate Apex coverage instead
  of coverage JSON.

EXAMPLES
  `sf acc-transformer transform -j "coverage.json" -r "coverage.xml" -f "sonar"`

  `sf acc-transformer transform -j "coverage.json" -r "coverage.xml" -f "cobertura"`

  `sf acc-transformer transform -j "coverage.json" -r "coverage.xml" -f "clover"`

  `sf acc-transformer transform -j "coverage.json" -r "coverage.info" -f "lcovonly"`

  `sf acc-transformer transform -j "coverage.json" -r "coverage.md" -f "markdown"`

  `sf acc-transformer transform -j "coverage.json" -r "coverage.txt" -f "github-actions"`

  `sf acc-transformer transform -j "coverage.json" -i "force-app"`

  `sf acc-transformer transform -j "coverage1.json" -j "coverage2.json" -r "coverage.xml" -f "sonar"`

  `sf acc-transformer transform -j "coverage.json" -j "flow-coverage.json" -r "coverage.md" -f "markdown" --label "Apex and Flow"`

  `sf acc-transformer transform -o "my-sandbox" -r "coverage.xml" -f "sonar"`

FLAG DESCRIPTIONS
  -j, --coverage-json=<value>...

    Path to a code coverage JSON file from the Salesforce CLI deploy or test command, or a line coverage JSON file such
    as Flow coverage. Repeat the flag to merge multiple files.

    When the same file appears in multiple inputs, covered lines are unioned across all inputs — if a line is covered in
    any input it is counted as covered in the final report, even if it is uncovered in others. Apex coverage files must
    all come from the same command (deploy or test). A line coverage file can be added to either, or used on its own. It
    lists each file's path, relative to the project root, and a hit count per line (0 is uncovered): `{ "files": [{
    "path": "force-app/main/default/flows/Close_Cases.flow-meta.xml", "lines": { "12": 1, "30": 0 } }] }`.

  -o, --target-org=<value>  Org to read aggregate Apex coverage from, instead of coverage JSON.

    Reads ApexCodeCoverageAggregate through the Tooling API: the combined coverage of every Apex test run in the org
    since its coverage was last cleared. Test runs during a deployment do not update it, so for deployment coverage use
    --coverage-json with the JSON the deploy command writes. Classes and triggers are matched to files in your package
    directories by name, as with coverage JSON.

  --label=<value>  Name of the coverage in the markdown heading and github-actions annotation titles.

    For example, "Apex and Flow" gives "Apex and Flow Code Coverage Report". Defaults to "Apex" when every input is Apex
    coverage, and to none ("Code Coverage Report") when any input is line coverage.
```

_See code: [src/commands/acc-transformer/transform.ts](https://github.com/mcarvin8/apex-code-coverage-transformer/blob/main/src/commands/acc-transformer/transform.ts)_
<!-- commandsstop -->

## Coverage Report Formats

Use `-f` / `--format` to choose the output format. Multiple `-f` values produce multiple files with the format in the name (e.g. `coverage-sonar.xml`, `coverage-cobertura.xml`).

| Format         | Description                | Typical use                             | Example                                                                                 |
| -------------- | -------------------------- | --------------------------------------- | --------------------------------------------------------------------------------------- |
| sonar          | SonarQube generic coverage | SonarQube, SonarCloud                   | `sf acc-transformer transform -j "coverage.json" -r "coverage.xml" -f "sonar"`          |
| cobertura      | Cobertura XML              | Codecov, Azure, Jenkins, GitLab, GitHub | `sf acc-transformer transform -j "coverage.json" -r "coverage.xml" -f "cobertura"`      |
| jacoco         | JaCoCo XML                 | Codecov, Jenkins, Maven, Gradle         | `sf acc-transformer transform -j "coverage.json" -r "coverage.xml" -f "jacoco"`         |
| lcovonly       | LCOV                       | Codecov, Coveralls, GitHub              | `sf acc-transformer transform -j "coverage.json" -r "coverage.info" -f "lcovonly"`      |
| clover         | Clover XML                 | Bamboo, Bitbucket, Jenkins              | `sf acc-transformer transform -j "coverage.json" -r "coverage.xml" -f "clover"`         |
| json           | Istanbul JSON              | Istanbul/NYC, Codecov                   | `sf acc-transformer transform -j "coverage.json" -r "coverage.json" -f "json"`          |
| json-summary   | JSON summary               | Badges, PR comments                     | `sf acc-transformer transform -j "coverage.json" -r "coverage.json" -f "json-summary"`  |
| simplecov      | SimpleCov JSON             | Codecov, Ruby tools                     | `sf acc-transformer transform -j "coverage.json" -r "coverage.json" -f "simplecov"`     |
| opencover      | OpenCover XML              | Azure DevOps, VS, Codecov               | `sf acc-transformer transform -j "coverage.json" -r "coverage.xml" -f "opencover"`      |
| html           | Full-source HTML report    | Browsers, CI artifacts                  | `sf acc-transformer transform -j "coverage.json" -r "coverage.html" -f "html"`          |
| markdown       | Markdown summary           | PR/MR comments, CI job summaries        | `sf acc-transformer transform -j "coverage.json" -r "coverage.md" -f "markdown"`        |
| github-actions | GitHub Actions annotations | GitHub Actions PR diff annotations      | `sf acc-transformer transform -j "coverage.json" -r "coverage.txt" -f "github-actions"` |

## CI/CD Integration

[`docs/ci`](docs/ci) has complete workflows to copy into your repository. Each one authenticates to an org, runs Apex tests, transforms the coverage, and sends it on. The comments at the top of each file list the secrets it needs.

| File                                                                             | CI provider     | What it does                                                                                      |
| -------------------------------------------------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------- |
| [`github-actions-sonarqube.yml`](docs/ci/github-actions-sonarqube.yml)           | GitHub Actions  | `sonar` report, scanned by SonarQube Server or SonarQube Cloud                                    |
| [`github-actions-codecov.yml`](docs/ci/github-actions-codecov.yml)               | GitHub Actions  | `cobertura` report, uploaded to Codecov                                                           |
| [`github-actions-pr-comment.yml`](docs/ci/github-actions-pr-comment.yml)         | GitHub Actions  | `markdown` table as a sticky PR comment and job summary, `github-actions` annotations on the diff |
| [`github-actions-parallel-merge.yml`](docs/ci/github-actions-parallel-merge.yml) | GitHub Actions  | Test suites in parallel jobs, coverage merged into one report                                     |
| [`gitlab-ci.yml`](docs/ci/gitlab-ci.yml)                                         | GitLab CI       | `cobertura` report for merge request diffs, plus the job's coverage percentage                    |
| [`azure-pipelines.yml`](docs/ci/azure-pipelines.yml)                             | Azure Pipelines | `cobertura` report published to the run's Code Coverage tab                                       |

The examples run `sf apex run test --code-coverage --wait 60 --output-dir coverage`, which writes `coverage/test-result-codecoverage.json`. To take coverage from a deployment instead, run `sf project deploy start --test-level RunLocalTests --coverage-formatters json --results-dir coverage` and point the transform at `coverage/coverage/coverage.json`.

### GitHub Action inputs and outputs

On GitHub Actions, the transform step runs as a native Action, so you don't need to install this plugin, or the Salesforce CLI if you only convert a coverage file:

```yaml
- name: Transform coverage
  uses: mcarvin8/apex-code-coverage-transformer@v5
  with:
    coverage-json: coverage/test-result-codecoverage.json
    output-report: coverage/apex-coverage-sonar.xml
    format: sonar
```

Repeatable inputs (`coverage-json`, `format`, `ignore-package-directory`, `exclude-pattern`) take one value per line. Several `coverage-json` files are merged: a line covered in any of them counts as covered. The Action sets `report-paths`, `coverage-percentage`, and `warnings` as step outputs:

```yaml
- name: Transform coverage
  id: transform
  uses: mcarvin8/apex-code-coverage-transformer@v5
  with:
    coverage-json: coverage/test-result-codecoverage.json
    format: |
      sonar
      markdown
    min-coverage: 80

- name: Use the coverage percentage
  run: echo "Coverage was ${{ steps.transform.outputs.coverage-percentage }}%"
```

On other CI providers, and for local or hook use, run `sf acc-transformer transform` (see [Automatic Transformation (Hook)](#automatic-transformation-hook)).

### Notes

- **Failing tests:** run the transform and upload steps even when tests fail (`if: ${{ !cancelled() }}` on GitHub Actions, `condition: succeededOrFailed()` on Azure Pipelines), so the report still reaches the team.
- **SonarQube:** index test classes as tests and exclude them from sources (`-Dsonar.exclusions=**/*Test.cls`, `-Dsonar.test.inclusions=**/*Test.cls`), so they don't count toward coverage. For a self-hosted `sonar-scanner`, pass the same `-D` properties with `-Dsonar.host.url` and the `SONAR_TOKEN` environment variable.
- **Markdown report:** an overall summary, a table per package directory, and a file table sorted lowest coverage first, so reviewers see the most actionable rows at the top.
- **Annotations:** the `github-actions` format writes one [`::warning`](https://docs.github.com/en/actions/reference/workflow-commands-for-github-actions) per uncovered Apex line and a `::notice` summary. Print the file in a step and the runner shows them on the PR diff. Pairs with [`sf-cat`](https://www.github.com/mcarvin8/sf-cat) for Salesforce Code Analyzer annotations on the same diff.

## Automatic Transformation (Hook)

Create `.apexcodecovtransformer.config.json` in the project root to transform coverage automatically after:

- `sf project deploy [start|validate|report|resume]`
- `sf apex run test`
- `sf apex get test`
- `sf hardis project deploy [smart|start|validate|quick]` and `sf hardis org test apex` (see [sfdx-hardis events](#sfdx-hardis-events))

> **Note:** The hook fires once per command and always processes a single coverage JSON. It cannot merge multiple inputs. If you need to merge coverage from multiple runs (e.g. split test batches), run the `sf acc-transformer transform` command manually with multiple `-j` flags after all runs complete.

Sample configs: [Salesforce CLI](https://raw.githubusercontent.com/mcarvin8/apex-code-coverage-transformer/main/docs/hook/salesforce-cli/.apexcodecovtransformer.config.json), [SFDX Hardis](https://raw.githubusercontent.com/mcarvin8/apex-code-coverage-transformer/main/docs/hook/sfdx-hardis/.apexcodecovtransformer.config.json).

| Key                        | Required   | Description                                                                                                                                  |
| -------------------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `deployCoverageJsonPath`   | For deploy | Path to deploy coverage JSON.                                                                                                                |
| `testCoverageJsonPath`     | For test   | Path to test coverage JSON.                                                                                                                  |
| `outputReportPath`         | No         | Output path (default: `coverage.[xml/info/json]` by format).                                                                                 |
| `format`                   | No         | Format(s), comma-separated (default: `sonar`).                                                                                               |
| `ignorePackageDirectories` | No         | Comma-separated package directories to ignore.                                                                                               |
| `minCoverage`              | No         | Minimum required line coverage percentage (0–100). Exits with an error if overall coverage is below this threshold.                          |
| `maxAnnotations`           | No         | Maximum `::warning` annotations emitted when `format` includes `github-actions` (default: `50`).                                             |
| `excludePatterns`          | No         | Comma-separated glob patterns for file paths to exclude (e.g. `**/*Test*,**/mock/**`). Matched against the relative path from the repo root. |
| `pullRequestComment`       | No         | sfdx-hardis events only: post the coverage summary as a Pull Request comment (default: `true`).                                              |

### sfdx-hardis events

sfdx-hardis 8.25.0 and later send an event as soon as Salesforce returns the result of a validation, a deployment or an Apex test run. The plugin listens to these events, so with sfdx-hardis you don't need `deployCoverageJsonPath` or `testCoverageJsonPath`: the event gives the path of `hardis-report/apex-coverage-results.json`.

The coverage of sfdx-hardis commands only goes through these events. The `sf project deploy` and `sf apex run test` commands that sfdx-hardis starts under the hood are skipped by the hook, so the coverage is transformed once per run.

| Event                         | Sent by                                                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `sfdx-hardis:validation-done` | `sf hardis project deploy smart` in check mode, `sf hardis project deploy validate`, `deploy start --dry-run` |
| `sfdx-hardis:deployment-done` | `sf hardis project deploy smart`, `sf hardis project deploy start`, `sf hardis project deploy quick`          |
| `sfdx-hardis:apex-tests-done` | `sf hardis org test apex`                                                                                     |

On each event, when `.apexcodecovtransformer.config.json` exists, the plugin:

1. Writes the reports set by `format` and `outputReportPath`.
2. Posts a markdown coverage summary (files sorted with the lowest coverage first) as a Pull Request comment, through the git provider sfdx-hardis is set up with (GitHub, GitLab, Azure DevOps, Bitbucket). There is one comment for validations, one for deployments and one for Apex test runs, and each later run updates its comment. The sfdx-hardis comments are left as they are. Set `pullRequestComment` to `false` to only write the reports.

Notes:

- The summary only counts Apex in the project's package directories, so it can differ from the org-wide coverage sfdx-hardis checks.
- `minCoverage` marks the comment as failing but does not fail the sfdx-hardis command. Use the sfdx-hardis coverage threshold (`apexTestsMinCoverageOrgWide`) to fail the job.
- A `deploy smart` run with several packages sends one event per package; each one overwrites the reports and the comment, so the last package wins.
- Turning the sfdx-hardis events off (`disablePluginEvents: true` in `.sfdx-hardis.yml` or `SFDX_HARDIS_DISABLE_PLUGIN_EVENTS=true`) also turns off this plugin in sfdx-hardis commands.

## Programmatic Usage

Other Node.js tools (CLI plugins, scripts, CI wrappers) can call the transformer directly instead of shelling out to `sf acc-transformer transform`. The API is ESM-only and ships in two npm packages, built from the same source and released with the same version:

- **`apex-code-coverage-transformer-core`** (recommended for libraries): the API only, with **no runtime dependencies**.
- **`apex-code-coverage-transformer`**: the Salesforce CLI plugin package, which also exports the API but installs the plugin's dependencies (`@salesforce/core`, `@oclif/core` and others).

```bash
npm install apex-code-coverage-transformer-core
```

The examples below import from `apex-code-coverage-transformer`; with the core package, import from `apex-code-coverage-transformer-core` instead. Everything else is identical.

```ts
import { transformCoverage, CoverageError } from 'apex-code-coverage-transformer';

const { summary, reports, warnings, passed } = await transformCoverage({
  inputs: ['coverage/coverage/coverage.json'], // file paths and/or already-parsed coverage JSON
  formats: ['cobertura', 'markdown'],
  write: false, // return report contents without writing files
  cwd: '/path/to/sfdx/project', // where to look for sfdx-project.json (default: process.cwd())
});

console.log(`${(summary.lineRate * 100).toFixed(2)}% across ${summary.fileCount} files`);
for (const file of summary.files) {
  console.log(file.path, file.coveredLines, '/', file.totalLines, 'uncovered:', file.uncoveredLines);
}
const markdown = reports.find((r) => r.format === 'markdown')?.content;
```

| Option                     | Default         | Description                                                                                                                                                                                                 |
| -------------------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `inputs`                   | (required)      | Coverage JSON file paths and/or parsed objects: Apex coverage (all deploy or all test) and line coverage (`{ files: [...] }`, see [Combining Apex and other coverage](#combining-apex-and-other-coverage)). |
| `formats`                  | `['sonar']`     | Output formats. `COVERAGE_FORMATS` lists every supported value.                                                                                                                                             |
| `outputReport`             | `coverage.xml`  | Base path for written reports. Multiple formats add a suffix (e.g. `coverage-sonar.xml`).                                                                                                                   |
| `write`                    | `true`          | When `false`, nothing is written and each report's `path` is `undefined`.                                                                                                                                   |
| `cwd`                      | `process.cwd()` | Directory to search upward from for `sfdx-project.json`.                                                                                                                                                    |
| `ignorePackageDirectories` | `[]`            | Package directories to skip.                                                                                                                                                                                |
| `excludePatterns`          | `[]`            | Glob patterns for repo-relative file paths to exclude.                                                                                                                                                      |
| `minCoverage`              | none            | Sets `passed: false` when overall coverage is below this percentage. Nothing is thrown.                                                                                                                     |
| `maxAnnotations`           | `50`            | Annotation limit for the `github-actions` format.                                                                                                                                                           |
| `label`                    | see description | Name in the `markdown` heading and `github-actions` titles. `Apex` when every input is Apex coverage, otherwise none.                                                                                       |

Known failures throw a `CoverageError` with a `code`: `UNKNOWN_INPUT_FORMAT`, `MIXED_INPUT_TYPES`, `UNSUPPORTED_FORMAT`, `NO_SFDX_PROJECT`, or `INVALID_LINE_COVERAGE`. Unreadable input files are skipped with a warning.

Everything exported from the package root follows semver. Deep imports are not supported.

### Line coverage from other sources

`renderCoverage` writes any per-file line coverage in every supported format, for coverage that doesn't come from the Salesforce CLI, such as Flow element coverage from [sf-flow-coverage](https://github.com/mcarvin8/sf-flow-coverage). It needs no `sfdx-project.json`, and paths are written as given. To combine it with Apex coverage in one report, pass `{ files: [...] }` to `transformCoverage` as one of its `inputs` instead.

```ts
import { renderCoverage } from 'apex-code-coverage-transformer-core';

const { summary, reports } = await renderCoverage({
  files: [
    {
      path: 'force-app/main/default/flows/Close_Cases.flow-meta.xml',
      lines: { 12: 1, 18: 1, 30: 0 }, // line number -> hit count; 0 is uncovered
    },
  ],
  formats: ['sonar', 'markdown'],
  outputReport: 'coverage/flow-coverage.xml',
  label: 'Flow', // Markdown heading becomes "Flow Code Coverage Report"
});
```

Each file takes a `path`, its `lines`, and an optional `name` (defaults to the file name up to its first dot). Lines left out aren't coverable, and a hit count above 0 counts as covered. A path listed more than once has its covered lines unioned. `renderCoverage` takes the same `formats`, `outputReport`, `write`, `excludePatterns`, `minCoverage` and `maxAnnotations` options as `transformCoverage`, returns the same result, and adds two more:

| Option  | Default         | Description                                                                             |
| ------- | --------------- | --------------------------------------------------------------------------------------- |
| `cwd`   | `process.cwd()` | Directory the paths are relative to. The `html` format reads source files from it.      |
| `label` | none            | What the coverage measures, used in the `markdown` heading and `github-actions` titles. |

Invalid input, such as a missing path, a line number below 1, or a negative hit count, throws a `CoverageError` with the code `INVALID_LINE_COVERAGE`.

## Troubleshooting

**File not in package directory** — File is omitted from the report:

```
Warning: The file name AccountTrigger was not found in any package directory.
```

**Duplicate Apex file across package directories** — Two packages contain a file with the same name (e.g. `AccountHelper.cls` in both `force-app` and `package2`). The first one found is used; the second is ignored:

```
Warning: Duplicate Apex file "AccountHelper.cls" found in multiple package directories. Using "force-app/main/default/classes/AccountHelper.cls"; ignoring "package2/main/default/classes/AccountHelper.cls".
```

Resolve by renaming one of the files or using `--ignore-package-directory` to exclude the package whose version should not be included.

**No files matched** — Report will be empty:

```
Warning: None of the files listed in the coverage JSON were processed. The coverage report will be empty.
```

**Mixed coverage types** — All `-j` inputs must be the same type (either all deploy or all test):

```
Error (1): All coverage JSON files must be the same type (deploy or test).
```

**Unknown JSON structure** — Input is not from deploy or test coverage:

```
Error (1): The provided JSON does not match a known coverage data format from the Salesforce deploy or test command.
```

**Missing project config** — Run from a directory that has (or has a parent with) `sfdx-project.json`:

```
Error (1): sfdx-project.json not found in any parent directory.
```

**Missing package directory** — A path in `sfdx-project.json` does not exist:

```
Error (1): ENOENT: no such file or directory: {packageDir}
```

**Deploy coverage line numbers** — Older Salesforce deploy command coverage reports could contain covered lines numbered past the end of a file ([forcedotcom/salesforcedx-vscode#5511](https://github.com/forcedotcom/salesforcedx-vscode/issues/5511), [forcedotcom/cli#1568](https://github.com/forcedotcom/cli/issues/1568)). Salesforce fixed this server-side in Winter '27 (API v68.0), and the fix applies regardless of the `--api-version` requested on the deploy. Versions 3.x and earlier of this plugin re-numbered those lines; starting with v4, deploy coverage lines are passed through as reported by Salesforce. If you still see out-of-range lines in deploy coverage, please [open an issue](https://github.com/mcarvin8/apex-code-coverage-transformer/issues).

## Questions or Issues?

Questions, issues? Missing an output format via `--format`? Open an [issue](https://github.com/mcarvin8/apex-code-coverage-transformer/issues).

## License

[MIT](LICENSE.md)
