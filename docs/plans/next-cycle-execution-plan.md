# Next-cycle execution plan

Snapshot: 2026-12-29, `main` at `7869de7`. This is a proposal for Arthur to approve once and then execute one PR at a time. It does not change code or merge anything.

## 1. Current state snapshot

### Package and branch

- `@llazyemail/simple-tags` is at **6.1.0** in `package.json` and `package-lock.json`. The default branch is `main`.
- The only version published to GitHub Packages is **5.0.0** (2026-10-06). The latest GitHub Release is also `v5.0.0`; there is no `v6.0.0` or `v6.1.0` tag.
- Runtime dependencies are `@llazyemail/component-types` 0.1.1 and `stringify-attributes` ^5.0.0. `engines` requires Node >=24; `.nvmrc` and all three Node workflows use Node 26.
- `main` has no branch protection and no active branch rulesets.

### Workflows

| Workflow              | Trigger                                | What it does                                                                                                                                                     |
| --------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ci.yml`              | Push and PR to `main`/`master`         | **Lint, Test, and Build**: `npm ci`, `format:check`, `lint`, `typecheck`, `test`, `build`.                                                                       |
| `visual-review.yml`   | Push and PR to `main`/`master`, manual | **Visual Component Review**: `npm run test:visual`, uploads `*.log` artifacts.                                                                                   |
| `npm-publish.yml`     | Every push to `main`, manual           | Installs, typechecks, builds, tests, packs, creates the `v<version>` GitHub Release, and publishes to `https://npm.pkg.github.com`. Manual `dry_run` only packs. |
| `auto-rebase-prs.yml` | Push to `main`, every 6 hours, manual  | Updates open PRs through the shared workflow.                                                                                                                    |

### GitHub Packages publish 401

The [latest publish run on `main`](https://github.com/LLazyEmail/_trying_simple_tags/actions/runs/52100599713) (2026-12-27) failed at `npm ci --no-audit --no-fund`:

```text
npm error code E401
npm error 401 Unauthorized - GET https://npm.pkg.github.com/@llazyemail%2fcomponent-types - unauthenticated: User cannot be authenticated with the token provided.
```

- The failure happens while **reading a dependency during install**, before the build, release, or `npm publish` steps.
- `.npmrc` reads the registry credential from `NODE_AUTH_TOKEN`. The install steps in `ci.yml` and `visual-review.yml` set `NODE_AUTH_TOKEN: ${{ secrets.GITHUB_TOKEN }}`, and those workflows pass. The install step in `npm-publish.yml` does not set it; only the final "Publish to GitHub Packages" step does.
- The same E401 appears in the publish runs on 2026-11-28, 2026-12-09, and 2026-12-21. Every merge to `main` will keep failing this way until the install step is fixed.
- The publish job already has `packages: write` and `contents: write`, and the `simple-tags` package is linked to this repository. The actual `npm publish` step has not been reached, so its authentication still needs to be confirmed after the install fix.

### Auto-rebase

- `LLazyEmail` repositories standardize on `LLazyEmail/pr-rebase/.github/workflows/reusable-auto-rebase.yml`. This repository already calls that workflow at `@v1` (migrated in #180), so no migration is needed.
- The caller enables conflict reporting, `has-conflicts` and `checks-failing` labels, and delegation of Renovate updates back to Renovate. Manual dispatch can target specific PRs; a real rebase with force-push is off by default.
- No repository secrets and no organization secrets are available to this repository, so `AUTO_REBASE_TOKEN` is absent. The shared workflow falls back to `GITHUB_TOKEN`, whose pushes do not re-trigger PR CI.
- The [latest scheduled auto-rebase run](https://github.com/LLazyEmail/_trying_simple_tags/actions/runs/52328711519) (2026-12-28) failed because #158, #147, #139, and #136 conflicted with `main`; `fail-on-skipped-conflicts` turns skipped conflicts into a red run. Those four PRs are now clean.

### Agent documentation and issues

- There is no `AGENTS.md` on `main`; draft #174 adds it. The draft still lists `src/config.ts`, which is not on `main`, and describes formatting as covering only `src/`, which #147 changes.
- `.github/copilot-instructions.md` still describes a plain-JavaScript library named `atherdon-newsletter-js-layouts-typography`.
- The README hierarchy table still lists `linkComponent` and `imageComponent` as built from atoms, while the same README and `CHANGELOG.md` say the template set sends link and image through base and layout.
- Open issues:
  - #2, Renovate Dependency Dashboard: Renovate cannot look up `@llazyemail/component-types` (`no-result`). Closed PRs #104 (`shx` ^0.4.0) and #105 (TypeScript 7) block recreating those updates.
  - #111, "think about it": an earlier copy of the integration plan, with owner questions.
  - #146, "think about using lit-typogtraph if it will satisfy our needs": the body only says "Removes lit-typography".
  - #102, "images arent contain hn markup anymore": no description or comments.
  - #57 ("structure"), #61 ("separation of concerns"), and #81 ("claude being toxic"): older discussions from when the source was JavaScript.
- None of these issues blocks the merge queue. Triage them separately after the queue is clear.

## 2. Open PR merge order and overlap audit

All 16 open PRs target `main`, are `MERGEABLE`/`CLEAN`, and pass both **Lint, Test, and Build** and **Visual Component Review**. Twelve are not drafts and four (#174–#177) are drafts. None changes the package version.

Recommended order:

| Order | PR   | Change                                                                                           | Files                                                                                  |
| ----- | ---- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| 1     | #181 | Adds and exports `composeEmail`                                                                  | `src/compose.ts`, `src/index.ts`, `tests/compose.test.ts`                              |
| 2     | #142 | Escapes `href` in the default link layout                                                        | `src/components/layouts/default.ts`, `tests/link-escape.test.ts`, `tests/link.test.ts` |
| 3     | #147 | Extends Prettier scripts to `tests`, `docs`, `README.md`, and `CHANGELOG.md`                     | `package.json`, four test files                                                        |
| 4     | #172 | Renovate: ESLint 10.16.0 → 10.17.0                                                               | `package.json`, `package-lock.json`                                                    |
| 5     | #158 | Adds `npm run test:coverage` and `@vitest/coverage-v8`                                           | `package.json`, `package-lock.json`                                                    |
| 6     | #174 | Draft: adds `AGENTS.md`                                                                          | `AGENTS.md`                                                                            |
| 7     | #175 | Draft: tag renderer and atom edge-case tests                                                     | `tests/tag-render-edge-cases.test.ts`                                                  |
| 8     | #176 | Draft: runnable examples and smoke test                                                          | `examples/*`, `tests/examples.test.ts`                                                 |
| 9     | #177 | Draft: architecture overview and pipeline/renderer tests                                         | `docs/architecture.md`, `tests/pipeline-and-renderer-edge-cases.test.ts`               |
| 10    | #139 | Rewrites the abstraction doc (+16/−120); needs Arthur's decision                                 | `docs/ABSTRACTION.md`                                                                  |
| 11    | #136 | Removes unused `buildImageAttributes` and `buildImageWrapper` (+1/−127); needs Arthur's decision | `src/helpers.ts`, `tests/helpers.test.ts`                                              |
| 12    | #168 | Renovate: Prettier 3.10.1 → 3.10.3                                                               | `package.json`, `package-lock.json`                                                    |
| 13    | #170 | Renovate: eslint-config-prettier 10.1.9 → 10.2.0                                                 | `package-lock.json`                                                                    |
| 14    | #171 | Renovate: @types/node 26.6.11 → 26.6.12                                                          | `package-lock.json`                                                                    |
| 15    | #173 | Renovate: typescript-eslint 8.75.0 → 8.79.0                                                      | `package-lock.json`                                                                    |
| 16    | #179 | Renovate: globals 17.15.0 → 17.15.1                                                              | `package-lock.json`                                                                    |

The four test files formatted by #147 are `tests/component-tags.test.ts`, `tests/image-boundary.test.ts`, `tests/pipeline.test.ts`, and `tests/seam-parity.test.ts`.

### File overlaps

- **`package.json`: #147, #158, #168, #172.** #147 and #158 both edit `scripts`: #147 changes `lint:prettier`, `format`, and `format:check`; #158 adds `test:coverage` and the coverage dev dependency. #168 and #172 change pinned dev dependency versions.
- **`package-lock.json`: #158, #168, #170, #171, #172, #173, #179.**
- No other file is changed by more than one open PR. This plan's file, `docs/plans/next-cycle-execution-plan.md`, is not touched by any of them.

### Conflict simulation

- Merging in the order #181 → #142 → #147 → #158 produces a conflict in `package.json` at #158. Resolving it means keeping both #147's wider formatting scope and #158's coverage script. In that order, #172 later conflicts with #158 in both `package.json` and `package-lock.json`.
- Moving #172 before #158, as in the table above, leaves a single conflict point: #158 conflicts in `package.json` and `package-lock.json`. Resolve both sides together there, then continue. The remaining PRs merge without textual conflicts in the simulation.
- A local combined tree of all 16 PRs, with those conflicts resolved by keeping every change, passed `npm ci` and `npm run verify` on Node 24: 35 test files, 331 tests.
- #147 makes CI check formatting for all of `tests/` and `docs/`. The combined run passed that wider check, including the files added by the drafts.
- Several PRs are behind `main` even though GitHub marks them clean: #168, #170, #171, #172, #174, #175, #176, and #177 are 8 commits behind, and #179 is 2 behind. The other seven are up to date.

### Decisions inside the queue

- **#136:** `buildImageAttributes` built image attributes and `buildImageWrapper` wrapped a linked image. On `main`, only `src/helpers.ts` and `tests/helpers.test.ts` reference them; `src/index.ts` does not export them. If approved, add to the PR description what the helpers did, that image components now build markup through atoms, and that the code can be restored from `7869de7`.
- **#139:** replaces most of `docs/ABSTRACTION.md`. If Arthur wants to preserve the older text, keep the old content marked as legacy and add the new description alongside it. #177 links to `docs/ABSTRACTION.md` but does not edit it.

## 3. Next-cycle execution milestones

Each new PR should be a draft, have one purpose, and run `npm run verify`. Serialize any PRs that touch the same files, especially `package.json` and `package-lock.json`.

### Milestone 1: Fix GitHub Packages publishing

1. **PR: authenticate the publish workflow's install step.** Change only `.github/workflows/npm-publish.yml`, adding `NODE_AUTH_TOKEN: ${{ secrets.GITHUB_TOKEN }}` to `npm ci --no-audit --no-fund`, as in `ci.yml`. This file is untouched by all open PRs, so this can land first.
2. After merge, check the publish run. It should create the `v6.1.0` release and publish `@llazyemail/simple-tags@6.1.0`, because that version is not yet published. Verify with `npm view @llazyemail/simple-tags@6.1.0 version` against GitHub Packages.
3. If the final publish step fails, inspect the package's Actions access settings before adding any new secret. Do not add a personal access token unless `GITHUB_TOKEN` proves insufficient.
4. **Optional PR: document the install authentication** in `docs/RELEASING.md`, only if the release steps need clarification.

### Milestone 2: Clear the 16-PR queue

1. Merge this plan PR whenever convenient; it has no file overlap.
2. Follow the order in section 2. Mark drafts #174–#177 ready after review.
3. Before merging #158, merge `main` into it and keep #147's formatting scripts, #172's ESLint version, and #158's coverage script and dependency. Run `npm ci` and `npm run verify`.
4. Let Renovate update its own branches (`delegate-bot-rebase`). For other PRs that need updating, use the manual dispatch of **Auto-rebase open PRs** with `pr-numbers`, or merge `main` into the branch. Do not force-push without approval.
5. Confirm both CI checks are green on each PR before merging. If an automatic update does not trigger CI, rerun or retrigger the checks.
6. If Arthur declines #136 or #139, close or rework that PR; the rest of the queue does not depend on either.

### Milestone 3: Release the merged changes

1. **PR: release notes and version.** Update `package.json`, `package-lock.json`, and `CHANGELOG.md` together. Record `composeEmail` (#181), default link escaping (#142), and the helper removal if #136 merged.
2. Choose the version before opening this PR. #181 is an additive feature. #142 changes rendered output for links containing characters that `escapeAttr` escapes; `CHANGELOG.md` describes the similar 6.0.0 escaping change as breaking.
3. Merge and confirm the new version is published to GitHub Packages.

### Milestone 4: Align with downstream consumers

Neither `LLazyEmail/nomoretogo_email_template` nor `LLazyEmail/markup-generator` declares `@llazyemail/simple-tags` in its current default-branch package manifests (excluding the `100 OLD MAIN` folder in `nomoretogo_email_template`).

- `nomoretogo_email_template` uses its own `html-typography-tags` (5.3.2) and `markup-generator` ^4.1.0. Its `template/packages/html-typography-tags/src/components/link.ts` takes `{ attributes, content }`, whereas this package's `linkComponent` takes `{ href, content }`.
- `markup-generator` 4.3.1 has `packages/email/src/writeGeneratedEmail.ts`, which writes already rendered HTML to a file.
- Both repositories declare Node >=20, while this package requires Node >=24.
- The documented integration target is `LLazyEmail/postmark-transactional-template-simple`. Its templates are not wired to this package yet; the README describes a consumer-owned `postmarkLayout` passed to `createComponents`.

Steps, after the release in Milestone 3:

1. **PR in this repo: consumer compatibility tests.** Add one new test file that renders representative links, images, and paragraphs through the public exports, including an `href` containing `&`, and checks the ESM and CommonJS build output. Use a packed local build for any manual check in the consumer repos.
2. **PR in `markup-generator`: optional integration test.** Install the exact published version as a dev dependency and test passing rendered simple-tags HTML to `writeGeneratedEmail`. Keep runtime dependencies unchanged.
3. **PR in `nomoretogo_email_template`: comparison only.** Add a test or fixture comparing one simple-tags component with the corresponding `html-typography-tags` component, without replacing existing rendering. Record the Node version difference.
4. **PR in `postmark-transactional-template-simple`: Postmark layout.** If approved, add the `postmarkLayout` described in `simple-tags-integration-plan.md` §7.2, using an exact published version. Migrate templates later, one PR per template.
5. **PR in this repo: document consumer status.** Append a short consumer section to `README.md`, keeping the existing text.

Consumers should install the published package; `CONTRIBUTING.md` rules out vendoring this package into the Postmark repo.

### Milestone 5: CI, auto-rebase, and agent-doc hygiene

1. **PR: update `AGENTS.md`** after #174, #147, and #158 merge. Remove the missing `src/config.ts` entry, document the wider formatting scope and `test:coverage`, and add the auto-rebase workflow.
2. **PR: annotate `.github/copilot-instructions.md`.** Add a note at the top pointing to `AGENTS.md` and the TypeScript entry point, preserving the existing text as legacy.
3. **PR: correct the README hierarchy table** for components that now use base and layout, and add `composeEmail` to the public surface list.
4. **PR: configure Renovate for GitHub Packages** in `renovate.json`, so #2 stops reporting the `@llazyemail/component-types` lookup failure. Keep the existing `config:recommended` setting. Separately consider grouping dev dependency updates to reduce lockfile overlaps.
5. **Optional CI PR:** run CI on both Node 24 (the minimum in `engines`) and Node 26 (the current CI version) in `.github/workflows/ci.yml`.
6. **Auto-rebase:** keep the current `LLazyEmail/pr-rebase` caller. If Arthur adds an `AUTO_REBASE_TOKEN` secret, verify that an automatic update re-triggers CI and that failing check names are reported. No workflow change is needed for that secret because the caller already uses `secrets: inherit`.
7. Review the older issues #57, #61, #81, #102, #111, and #146 with Arthur, and close only those he confirms are resolved.

## 4. Open decisions for Arthur

1. **Publishing:** Fix the publish workflow first by passing `GITHUB_TOKEN` to its install step, and allow the resulting merge to publish the currently unpublished 6.1.0?
2. **Merge queue:** Merge all 16 PRs in the order in section 2, marking drafts #174–#177 ready and merging the six Renovate PRs?
3. **Cleanup and docs:** Merge #136 (remove the two unused image helpers, after adding removal and recovery notes) and #139 (rewrite `docs/ABSTRACTION.md`) as they are? If no, hold both and rework them.
4. **Consumers:** Start consumer integration with test-only PRs in `markup-generator` and `nomoretogo_email_template`, followed by the Postmark layout in `postmark-transactional-template-simple`?
5. **Auto-rebase token:** Add an `AUTO_REBASE_TOKEN` secret so automatically updated PRs re-trigger CI?
