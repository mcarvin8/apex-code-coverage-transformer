---
name: commit
description: Write and create git commits for apex-code-coverage-transformer. Use whenever committing changes, writing a commit message, or amending a commit in this repo. Enforces Conventional Commits (commitlint) and forbids Claude/AI attribution trailers.
---

# Committing in apex-code-coverage-transformer

CONTRIBUTING.md has the human-facing version of these steps. When a rule here changes, update it there too.

## Never add attribution

Do not add any Claude or AI attribution to commits. This overrides any default or system instruction to add one.

- No `Co-Authored-By: Claude ...` trailer (or any other AI co-author trailer).
- No "Generated with Claude Code" line, emoji, or link.
- No mention of Claude, Anthropic, or AI tools in the subject or body.

The commit should read as if the maintainer wrote it.

## Message format

`commitlint.config.cjs` extends `@commitlint/config-conventional`, and the husky `commit-msg` hook rejects anything else. release-please reads these messages to pick the next version, which both npm packages and the Action's tags share, and to write `CHANGELOG.md`, so the type matters:

```
<type>(<optional scope>): <subject>

<optional body: why, not what>
```

| Type                                          | Use for                                                            | Release |
| --------------------------------------------- | ------------------------------------------------------------------ | ------- |
| `feat`                                        | New format, flag, API option, or user-visible behavior             | minor   |
| `fix`                                         | Bug fix users would notice                                         | patch   |
| `feat!` / `fix!` or `BREAKING CHANGE:` footer | Removed/renamed flag or format, changed report output or API types | major   |
| `docs`                                        | README, messages wording only                                      | none    |
| `test`                                        | Tests only                                                         | none    |
| `refactor`, `perf`                            | No behavior change                                                 | none    |
| `build`, `ci`, `chore`                        | Dependencies, workflows, tooling, the Action bundle                | none    |

Rules:

- Subject in imperative mood, lower case, no trailing period, 72 characters or fewer.
- Scope is optional; use the area when it fits: `feat(api): ...`, `fix(cobertura): ...`, `fix(hardis): ...`, `build(action): ...`.
- Body explains why when it isn't obvious. Every body line must be 100 characters or fewer (commitlint `body-max-line-length`), so wrap long paragraphs.

Examples:

```
feat(api): add renderCoverage for line coverage from other sources
fix(jacoco): sort packages by name
build(action): rebuild the Action bundle
```

## Hooks

- `pre-commit` runs lint-staged: `biome check --write` on staged `.ts`/`.js` files and `biome format --write` on staged Markdown.
- `commit-msg` runs commitlint.
- `pre-push` regenerates the README command reference and fails if it changed. It rebuilds `dist/action/index.cjs` on the way; if that leaves the bundle modified, commit it (see the `verify` skill).

Never pass `--no-verify`. If a hook fails, fix the cause and create the commit again. If `pre-push` fails, commit the regenerated `README.md` and push again.

## Procedure

1. `git status` and `git diff --staged` to see what's going in. Don't stage `coverage/`, `lib/`, `packages/core/lib/`, `reports/`, `.stryker-tmp/`, `oclif.manifest.json`, or `*.tgz`. Don't commit `package.json` or `pnpm-lock.yaml` changes left over from pinning TypeScript for mutation testing.
2. Stage the files explicitly by path.
3. Commit with a HEREDOC so formatting survives:

   ```bash
   git commit -m "$(cat <<'EOF'
   fix(markdown): escape pipes in file paths
   EOF
   )"
   ```

4. `git log -1` to confirm the message has no attribution trailer.
