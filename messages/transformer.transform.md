# summary

Transform Salesforce Apex code coverage from deployments, test runs, or an org into reports for SonarQube, SonarCloud, GitHub, GitLab, Azure, Bitbucket, and other tools.

# description

Transform Salesforce Apex code coverage from deployments, test runs, or an org into reports for SonarQube, SonarCloud, GitHub, GitLab, Azure, Bitbucket, and other tools. With --target-org, read the org's aggregate Apex coverage instead of coverage JSON.

# examples

- `sf acc-transformer transform -j "coverage.json" -r "coverage.xml" -f "sonar"`
- `sf acc-transformer transform -j "coverage.json" -r "coverage.xml" -f "cobertura"`
- `sf acc-transformer transform -j "coverage.json" -r "coverage.xml" -f "clover"`
- `sf acc-transformer transform -j "coverage.json" -r "coverage.info" -f "lcovonly"`
- `sf acc-transformer transform -j "coverage.json" -r "coverage.md" -f "markdown"`
- `sf acc-transformer transform -j "coverage.json" -r "coverage.txt" -f "github-actions"`
- `sf acc-transformer transform -j "coverage.json" -i "force-app"`
- `sf acc-transformer transform -j "coverage1.json" -j "coverage2.json" -r "coverage.xml" -f "sonar"`
- `sf acc-transformer transform -j "coverage.json" -j "flow-coverage.json" -r "coverage.md" -f "markdown" --label "Apex and Flow"`
- `sf acc-transformer transform -o "my-sandbox" -r "coverage.xml" -f "sonar"`

# flags.coverage-json.summary

Path to a code coverage JSON file from the Salesforce CLI deploy or test command, or a line coverage JSON file such as Flow coverage. Repeat the flag to merge multiple files.

# flags.coverage-json.description

When the same file appears in multiple inputs, covered lines are unioned across all inputs — if a line is covered in any input it is counted as covered in the final report, even if it is uncovered in others. Apex coverage files must all come from the same command (deploy or test). A line coverage file can be added to either, or used on its own. It lists each file's path, relative to the project root, and a hit count per line (0 is uncovered): `{ "files": [{ "path": "force-app/main/default/flows/Close_Cases.flow-meta.xml", "lines": { "12": 1, "30": 0 } }] }`.

# flags.target-org.summary

Org to read aggregate Apex coverage from, instead of coverage JSON.

# flags.target-org.description

Reads ApexCodeCoverageAggregate through the Tooling API: the combined coverage of every Apex test run in the org since its coverage was last cleared. Test runs during a deployment do not update it, so for deployment coverage use --coverage-json with the JSON the deploy command writes. Classes and triggers are matched to files in your package directories by name, as with coverage JSON.

# flags.output-report.summary

Path to the code coverage file that will be created by this plugin.

# flags.format.summary

Output format for the coverage report.

# flags.ignore-package-directory.summary

Ignore a package directory when looking for matching files in the coverage report.

# flags.min-coverage.summary

Minimum required line coverage percentage (0–100). The command exits with an error if overall coverage is below this threshold. Reports are still written before the check.

# flags.max-annotations.summary

Maximum number of GitHub Actions ::warning annotations to emit when using --format github-actions. Defaults to 50. Annotations beyond this limit are summarised in a ::notice line.

# flags.exclude-pattern.summary

Glob pattern for file paths to exclude from the coverage report. Matched against the relative path from the repo root (e.g. force-app/main/default/classes/MyClass.cls). Repeat the flag for multiple patterns.

# flags.label.summary

Name of the coverage in the markdown heading and github-actions annotation titles.

# flags.label.description

For example, "Apex and Flow" gives "Apex and Flow Code Coverage Report". Defaults to "Apex" when every input is Apex coverage, and to none ("Code Coverage Report") when any input is line coverage.
