# apex-code-coverage-transformer site (GitHub Pages)

This branch is the site at <https://mcarvin8.github.io/apex-code-coverage-transformer/>. It is
not part of the plugin's source and has no history in common with `main`.

- `index.html`: the home page. The version and download count come from npm when the page loads.
- `integrations/`: SonarQube, Codecov, GitHub pull requests, GitLab, Azure DevOps and parallel
  suites, from the workflows in `docs/ci` on `main`.
- `formats/`: every `--format`, with a screenshot of the HTML report.
- `hooks/`: the Salesforce CLI and sfdx-hardis hooks, from `docs/hook` on `main`.
- `examples/coverage.html`: a copy of `test/fixtures/baselines/html_baseline.html` on `main`,
  the plugin's real HTML output for its test project. The Markdown and annotation examples on the
  integrations page come from the same baselines.
- `assets/html-report.png`: a screenshot of that report. `assets/og.png`, the link preview image,
  is drawn from `assets/og.html` (see the comment in it).
- `assets/site.css`: shared styles, the same as the aplint, sf-decomposer and sf-flow-coverage sites.

The pages are written by hand. The command reference, programmatic API and troubleshooting stay in
the README on `main`, so the site links to them instead of copying them. Edit these pages when a
feature ships or a workflow in `docs/ci` changes, and copy the baselines again when the HTML or
Markdown output changes.
