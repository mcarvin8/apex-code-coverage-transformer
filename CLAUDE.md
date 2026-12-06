# apex-code-coverage-transformer

Salesforce CLI plugin (`sf acc-transformer transform`) that converts Apex coverage JSON from the Salesforce CLI, and line coverage from other sources such as Flows, into SonarQube, Cobertura, JaCoCo, LCOV, Clover, HTML, Markdown, and other formats.

- One source tree, three deliverables: the CLI plugin (`src/commands`, `src/hooks`), the dependency-free `apex-code-coverage-transformer-core` package (`src/index.ts` and what it imports, built to `packages/core`), and the GitHub Action (`src/action`, bundled to the committed `dist/action/index.cjs`).
- Logic in `src/transformers` and `src/utils`, one handler per format in `src/handlers`, help text in `messages/*.md`.
- Tooling: pnpm, Biome, Vitest, Stryker, knip, wireit, husky + commitlint, release-please. No ESLint, Prettier, Mocha, nyc, npm installs, or yarn.
- Never add Claude/AI attribution (Co-Authored-By trailers, "Generated with Claude Code") to commits or PRs.
- Commit as the maintainer, not as Claude. Before the first commit in a session, run `git config user.name "Matt Carvin"` and `git config user.email "90224411+mcarvin8@users.noreply.github.com"` in the repo, and check `git log -1 --format='%an <%ae>'` after committing.

Skills in `.claude/skills`:

- `commit`: Conventional Commits, hooks, no attribution.
- `pull-request`: PR title/description, no attribution.
- `verify`: build, lint, test, Action bundle, mutation testing, Windows Vitest gotcha.
- `add-format`: adding or changing a coverage report format.
