# AGENTS.md

Guide for AI agents and contributors working in `LLazyEmail/_trying_simple_tags`, the source of the `@llazyemail/simple-tags` package.

Every command and path below was checked against `main`. For the design and architecture, read [README.md](README.md) first; this file focuses on how to work in the repo safely.

## What this repo is

- A runtime library of pure functions: each component takes a props object and returns an HTML string. No DOM, no network, no shared state.
- The **contract** (props and function signatures) lives in `@llazyemail/component-types`, published from [`LLazyEmail/postmark-transactional-template-simple`](https://github.com/LLazyEmail/postmark-transactional-template-simple). This repo is the **implementation** and depends on that package.
- Published to GitHub Packages (`https://npm.pkg.github.com`), not the public npm registry.
- Source is TypeScript. The entry point is `src/index.ts`.

Rules carried over from the README and [CONTRIBUTING.md](CONTRIBUTING.md):

- Do not vendor this package into the Postmark repo. Consumers depend on the published version.
- Do not import Postmark template code from here.
- Do not teach this package Postmark class names. A Postmark theme is meant to implement `Layouts` on its own side.

## Requirements

- Node.js `>=24` (`engines` in `package.json`). CI and the publish workflow use Node 26, and `.nvmrc` pins `26`.
- `npm ci` needs read access to GitHub Packages, because `@llazyemail/component-types` is installed from there. `.npmrc` reads the token from `NODE_AUTH_TOKEN`:

  ```bash
  export NODE_AUTH_TOKEN=<token with read:packages>
  npm ci
  ```

  Without it, install fails with `401 Unauthorized` on `@llazyemail/component-types`.

## Commands

| Command                | What it does                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------------ |
| `npm ci`               | Clean install from `package-lock.json` (needs `NODE_AUTH_TOKEN`, see above)                |
| `npm run format:check` | `prettier --check src/`                                                                    |
| `npm run format`       | `prettier --write src/` (rewrites files)                                                   |
| `npm run lint`         | `eslint src`                                                                               |
| `npm run lint:fix`     | `eslint src --fix`                                                                         |
| `npm run typecheck`    | `tsc --noEmit`                                                                             |
| `npm test`             | `vitest run`                                                                               |
| `npm run test:watch`   | `vitest` in watch mode                                                                     |
| `npm run test:visual`  | `vitest run tests/visual-review.test.ts`, prints rendered components for manual inspection |
| `npm run build`        | `npm run clean && npm run bundle` (tsup)                                                   |
| `npm run dev`          | `tsup --watch`                                                                             |
| `npm run verify`       | `format:check`, `lint`, `typecheck`, `test`, and `build` in sequence                       |

Before opening a pull request, run the same loop CI runs:

```bash
npm run verify
```

Notes:

- `format:check`, `format`, and `lint:prettier` only look at `src/`. Several files outside `src/` (tests, `types/`, workflow YAML) are not Prettier-clean on `main`, so do not run `prettier --write .` across the repo; it would reformat unrelated files.
- ESLint ignores `tests/**`, `tsup.config.js`, `vitest.config.ts`, `dist/**`, and `coverage/**`. Typecheck does cover `src`, `tests`, `types`, `templates`, `registry.ts`, and the config files.
- `npm run lint:prettier` is the same as `npm run format`.

## Layout

```text
src/
  index.ts                   public entry; default export is the component map
  components.ts              assembles the 15 components + atoms; `satisfies TypographyComponents`
  components/
    *.ts                     one public component per file (heading, paragraph, link, image, ...)
    button2.ts               the `buttonComponent` implementation
    mainTitle.ts             the `titleComponent` implementation
    atoms/                   text, link, image, spacer, divider
    base/                    normalizes props for the base -> layout path
    layouts/                 default.ts and minimal.ts layouts
    factory.ts               createComponents(layouts), Layouts type
  tags/render.ts             structured tag renderer (renderTag, EmailRenderer, ...)
  pipeline.ts                Pipeline string-step chain
  escape.ts                  escapeHtml / escapeAttr
  errors.ts                  RenderError
  helpers.ts                 shared inline-style fragments
  config.ts                  legacy config values, not imported by the package
  stringify-attributes.d.ts  type declaration for stringify-attributes
types/                       tag, layout, renderer, pipeline, template types
templates/welcomeEmail.ts    example template, not exported from the package
registry.ts                  example TemplateRegistry, not exported from the package
tests/                       Vitest tests (*.test.ts), snapshots in tests/__snapshots__/
docs/                        ABSTRACTION.md, RELEASING.md
data/template.html           HTML email template file
dist/                        tsup output (gitignored), do not edit
```

Some folders under `tests/` hold Markdown fixtures and files named `*.te-st.js` / `*.tezt.js`. They are legacy material: Vitest only picks up `tests/**/*.test.ts` and `tests/**/*.test.js`, and `tsconfig.json` excludes those names.

Build output (`tsup.config.js`):

| File                 | Format                                                                |
| -------------------- | --------------------------------------------------------------------- |
| `dist/index.cjs.js`  | CommonJS (`main`)                                                     |
| `dist/index.es.js`   | ESM (`module`)                                                        |
| `dist/index.iife.js` | Browser IIFE, global `newsletterLayoutsTypographyPlainJS` (`browser`) |
| `dist/index.d.ts`    | Type declarations (`types`)                                           |

## Conventions for code changes

- Components are plain functions that return template-literal HTML strings. No JSX or virtual DOM.
- Keep one component per file. A new public component must be registered in `src/components.ts` and match the `TypographyComponents` contract from `@llazyemail/component-types`.
- Keep `imageComponent` (the image) and `imageLinkedComponent` (the anchor around that image) separate.
- Default markup intentionally keeps the old newsletter style (inline styles, fixed 220x134 image, `data-file-id`, `{href}` placeholder). Do not "modernize" it without an explicit request; default output is part of the contract.
- Escaping boundary ([SECURITY.md](SECURITY.md)): the package escapes attribute values it owns (`src`, `alt`, linked `href`) and tag text. Nested component `content` is trusted HTML so components can wrap each other. Report escaping or injection bugs privately through a security advisory, not a public issue.
- Put tests in `tests/*.test.ts`, named after the unit (`tests/link.test.ts`, `tests/atoms.test.ts`). `tests/components.snapshot.test.ts` uses snapshots; if you intentionally change markup, review the snapshot diff instead of blindly updating it.
- Style: 2-space indent, single quotes, LF line endings (`.editorconfig`, `.prettierrc`).
- `.github/copilot-instructions.md` is partly outdated (it describes plain JavaScript `.js` sources and `src/components.js`). Prefer this file and the README when they disagree.

## Pull requests

- Branch from `main`. Recent branches use prefixes such as `docs/`, `test/`, `chore/`, `feat/`, and `fix/`.
- Keep one change per pull request.
- Fill in [.github/PULL_REQUEST_TEMPLATE.md](.github/PULL_REQUEST_TEMPLATE.md): a summary and the test-plan checklist (`format:check`, `lint`, `typecheck`, `test`, `build`).
- Update the README and docs when behavior changes; [CHANGELOG.md](CHANGELOG.md) records user-visible changes per version.

## CI and releases

Workflows in `.github/workflows/`:

- `ci.yml` runs on pushes and pull requests to `main`/`master`: `npm ci`, `format:check`, `lint`, `typecheck`, `test`, `build`.
- `visual-review.yml` runs `npm run test:visual` and uploads `*.log` files as an artifact.
- `npm-publish.yml` runs on every push to `main`: typecheck, build, test, `npm pack --dry-run`, then creates the `v<version>` GitHub Release and publishes to GitHub Packages if that version is not published yet.

Releasing ([docs/RELEASING.md](docs/RELEASING.md)) is automatic: bump `version` in `package.json` in the pull request, and merging to `main` publishes it. The package name must stay `@llazyemail/simple-tags`.

Dependency updates come from Renovate (`renovate.json`) on `renovate/*` branches.
