# Architecture

This document describes how `@llazyemail/simple-tags` is put together, as
verified against the source in `src/`, `types/`, and the build configuration
on `main`. For the base/layout abstraction specifically, see
[`docs/ABSTRACTION.md`](./ABSTRACTION.md); for releases, see
[`docs/RELEASING.md`](./RELEASING.md).

The package is a collection of pure functions that turn props (or structured
"tag" objects) into HTML strings for email templates. There is no runtime
state, DOM, or framework dependency.

## Module layout

| Path                            | Responsibility                                                                                                                                                                                        |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/index.ts`                  | Public entry point. Default-exports the typography component map and re-exports atoms, `RenderError`, `Pipeline`, the tag renderers, `createComponents`, the layout namespaces, and the public types. |
| `src/components.ts`             | Builds the default export: an object with 15 typography components plus the `atoms` namespace.                                                                                                        |
| `src/components/*.ts`           | The public typography components (`paragraph`, `heading`, `link`, `image`, `button2`, ...).                                                                                                           |
| `src/components/base/`          | Data-only "base" functions that return plain objects (`{ type, content }`). Internal.                                                                                                                 |
| `src/components/layouts/`       | `default.ts` (email-client styled markup) and `minimal.ts` (plain semantic markup).                                                                                                                   |
| `src/components/factory.ts`     | `createComponents(layouts)`, which pairs base functions with any layout set implementing `Layouts`.                                                                                                   |
| `src/components/atoms/`         | Low-level HTML builders: `text`, `link`, `image`, `spacer`, `divider`, and the `atoms` object.                                                                                                        |
| `src/components/image.ts`       | Also exports `renderEmailImage` and `wrapEmailImage`, shared by the image layout and `imageLinked`. Internal.                                                                                         |
| `src/tags/render.ts`            | Structured tag renderers: `renderTag`, `EmailRenderer`, and the five per-kind renderers.                                                                                                              |
| `src/pipeline.ts`               | `Pipeline`, a left-to-right chain of string transforms.                                                                                                                                               |
| `src/escape.ts`                 | `escapeHtml` / `escapeAttr`. Internal.                                                                                                                                                                |
| `src/errors.ts`                 | `RenderError`.                                                                                                                                                                                        |
| `src/helpers.ts`                | Shared inline-style constants (`EMAIL_CLIENT_STYLES`, `LINK_STYLE`, `IMAGE_STYLE`) and legacy image helpers. Internal.                                                                                |
| `src/config.ts`                 | Static newsletter constants. Not imported by any other module.                                                                                                                                        |
| `src/stringify-attributes.d.ts` | Ambient type declaration for the `stringify-attributes` dependency.                                                                                                                                   |
| `types/`                        | Tag, layout, renderer, pipeline, and template contracts. Re-exported through `types/index.ts`.                                                                                                        |
| `registry.ts`, `templates/`     | `TemplateRegistry` and a `WelcomeEmail` example built on `ITemplate`. Not part of the published bundle (the tsup entry is only `src/index.ts`).                                                       |

## Layers: atoms, components, tags

The library exposes three independent ways to produce HTML.

### 1. Atoms (`src/components/atoms/`)

Atoms are generic HTML builders with defaults for every prop:

| Atom      | Element             | Defaults                                                       |
| --------- | ------------------- | -------------------------------------------------------------- |
| `text`    | `<{tag}>`           | `tag: 'p'`, `content: ''`                                      |
| `link`    | `<a>`               | `href: '#'`, `target: '_blank'`, `rel: 'noopener noreferrer'`  |
| `image`   | `<img ... />`       | `src: ''`, `alt: ''`; `width`/`height` only emitted when given |
| `spacer`  | `<div>&nbsp;</div>` | `size: 16` (sets `height`, `line-height`, `font-size`)         |
| `divider` | `<hr ... />`        | `color: '#E5E7EB'`, `thickness: 1`, `margin: '16px 0'`         |

Every atom accepts an `attributes` string that is inserted verbatim before
the closing `>`. Empty optional attributes (`className`, `style`, `rel`) are
omitted. **Atoms do not escape their inputs**: `content`, `href`, `src`,
`tag`, `style`, and `attributes` are interpolated as-is, so callers must pass
trusted or pre-escaped values. The `text` atom also uses `tag` for the
closing tag.

Atoms are exported individually (`text`, `link`, `image`, `spacer`,
`divider`) and grouped as `atoms`; the default export also carries
`atoms`. The higher-level image components are built on atoms:
`renderEmailImage` calls the `image` atom (after escaping `src` and
`altText` with `escapeAttr`), `wrapEmailImage` nests three `text` atoms
(`p` > `span` > `span`), and `imageLinkedComponent` wraps the image in the
`link` atom.

### 2. Typography components (`src/components.ts`, default export)

The default export is an object with these keys, in order:
`headingComponent`, `imageComponent`, `imageLinkedComponent`,
`italicComponent`, `linkComponent`, `listComponent`, `listItemComponent`,
`titleComponent`, `mainTitleImageComponent`, `paragraphComponent`,
`paragraphComponentUpdated`, `strongComponent`, `subtitleComponent`,
`separatorComponent`, `buttonComponent`, `atoms`.

Components fall into three implementation styles:

- **Base + default layout**: `italic`, `link`, `list`, `listItem`,
  `paragraph`, `strong`, `heading`, `title` (`mainTitle.ts`), and `image`
  call a base function and pass the result to the matching layout in
  `layouts/default.ts`. `mainTitleImageComponent` delegates to
  `imageComponent`.
- **Atom composition**: `imageLinkedComponent` builds the image from atoms and
  defaults `href` to the literal `{href}` placeholder.
- **Direct templates**: `button2`, `subtitle`, `separator`, and
  `paragraphComponentUpdated` build their markup inline, using
  `stringify-attributes` for attribute strings. `separatorComponent`
  renders `<em>***</em>` when no `src` is given; its props argument is optional.

#### Base + layout abstraction and the factory

A base function such as `baseParagraph({ content })` returns
`{ type: 'paragraph', content }`; a layout turns that data into HTML. The
public components always use `layouts/default.ts`. To render with another
layout set, use the factory:

```ts
import { createComponents, minimalLayouts } from '@llazyemail/simple-tags';

const minimal = createComponents(minimalLayouts);
minimal.italic({ content: 'hi' }); // '<em>hi</em>'
```

`createComponents` returns `italic`, `link`, `list`, `listItem`,
`paragraph`, `strong`, `image`, `heading`, and `title`. A layout set must
provide all nine layout functions; a missing one throws a `TypeError` when
that component is called. `defaultLayouts` and `minimalLayouts` are exported
as namespaces. Differences: default italic is `<i>`, minimal is `<em>`;
default strong is `<strong style="font-weight: bolder;">`, minimal is
`<b>`; the default image layout adds the centered paragraph/span wrapper,
the minimal one is a bare `<img>`.

### 3. Structured tags (`src/tags/render.ts`)

Tags are plain objects discriminated by `kind`. All tags extend `BaseTag`
(`id?`, `className?`, `style?: Record<string, string>`).

| `kind`       | Type                                                                     | Output                                                    | Required            |
| ------------ | ------------------------------------------------------------------------ | --------------------------------------------------------- | ------------------- |
| `header`     | `HeaderTag` (`text`, `align?`)                                           | `<h1>`                                                    | non-blank `text`    |
| `footer`     | `FooterTag` (`text`)                                                     | `<footer>`                                                | non-blank `text`    |
| `content`    | `ContentBlockTag` (`content`, `width?`)                                  | `<div>`                                                   | non-blank `content` |
| `two-column` | `TwoColumnLayout` (`left`, `right`, `gap?`)                              | `<table><tr><td>…</td><td>…</td></tr></table>`            | none                |
| `hero`       | `HeroSection` (`title`, `subtitle?`, `imageSrc?`, `imageAlt?`, `align?`) | `<section>` with optional `<img>`, `<h1>`, optional `<p>` | non-blank `title`   |

#### `renderTag`

`renderTag(tag)` switches on `tag.kind` and delegates to
`headerRenderer`, `footerRenderer`, `contentBlockRenderer`,
`twoColumnRenderer`, or `heroRenderer` (all exported, each implementing
`IRenderer<T>`). Any other `kind` hits the `default` branch, where the
`never` assignment is compile-time only; at runtime it throws
`RenderError('tag', 'unsupported tag ' + JSON.stringify(tag))`.

Details verified against the code:

- Required-field checks use `requireText`, which rejects `undefined`, `''`,
  and whitespace-only strings with `RenderError(kind, '<field> is required')`.
  The original (untrimmed) value is rendered.
- `header` and `hero` append `text-align:<align>` after the `style` entries.
- `content` appends `width:<width>px` when `width != null`, so `width: 0`
  renders `width:0px`. Its `content` is **not** escaped, because it is
  meant to hold already-rendered HTML.
- `two-column` defaults `gap` to `16` and uses `gap / 2` as the inner
  padding of each cell. `left` and `right` are inserted as raw HTML.
- `hero` renders the image only when `imageSrc` is truthy, uses `''` for a
  missing `imageAlt`, and renders the subtitle `<p>` only when `subtitle`
  is truthy.

#### `EmailRenderer`

`new EmailRenderer().renderAll(tags)` maps `renderTag` over the array and
joins the results with no separator. An empty array returns `''`. If any tag
fails, the `RenderError` propagates and no partial result is returned.

## Escaping and style serialization

`escapeHtml(value)` replaces `&`, `<`, `>`, and `"` (in that order) with
their entities. Single quotes and other characters are left unchanged.
`escapeAttr` is the same function. It assumes a string input; non-strings
throw a `TypeError`.

Where escaping happens:

| Surface                                                                                  | Escaped?                                                |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Tag `id`, `className`, serialized `style`                                                | yes                                                     |
| `header`/`footer` `text`, `hero` `title`/`subtitle`/`imageSrc`/`imageAlt`                | yes                                                     |
| `content` block `content`, two-column `left`/`right`                                     | no (raw HTML by design)                                 |
| `imageComponent` / `imageLinkedComponent` `src`, `altText`, `href`                       | yes (`escapeAttr`)                                      |
| `stringify-attributes` values (button, separator, list item, heading, updated paragraph) | handled by that library (e.g. `x"y` becomes `x&quot;y`) |
| Atoms                                                                                    | no                                                      |
| Default link layout `href` (`linkComponent`)                                             | no on `main`                                            |

Style serialization for tags (`styleToString`) turns `tag.style` into
`key:value` pairs in object insertion order, joined with `;`, then appends
the renderer's extra declaration (`text-align:…`, `width:…px`, or
`width:100%;border-collapse:collapse`) if present. The joined string is
escaped and emitted as ` style="…"`. If there is nothing to emit, no
`style` attribute is written. `openAttrs` writes `id` before `class`
before `style`, and skips `id`/`className` when they are falsy.

`stringify-attributes` prefixes each attribute with a space, renders
`true` as a bare attribute name, drops `false`, `null`, and `undefined`,
and joins arrays with spaces.

## `RenderError`

`RenderError extends Error` with a public `tagName: string`. The message is
`"[${tagName}] ${message}"` and `name` is `'RenderError'`, so callers can
catch it with `instanceof RenderError` or read `error.tagName` to find the
failing tag kind.

## `Pipeline`

```ts
export class Pipeline implements IPipeline {
  constructor(public steps: PipelineStep[]) {}
  run(input: string): string {
    return this.steps.reduce((value, step) => step(value), input);
  }
}
```

- Steps are `(input: string) => string` and run left to right; each step
  receives the previous step's return value.
- With no steps, `run` returns the input unchanged.
- The constructor keeps the **same array reference** it is given. Pushing to
  or splicing that array afterwards changes what later `run` calls execute.
  Pass a copy (`new Pipeline([...steps])`) if you need isolation.
- An error thrown by a step propagates unchanged; later steps are not run.
- There is no validation: a `null` `steps` or a non-function step throws a
  `TypeError` from `run`, and a step returning a non-string passes that
  value on.

## Public API summary

Runtime exports from `src/index.ts`: default (typography components),
`atoms`, `text`, `link`, `image`, `spacer`, `divider`, `RenderError`,
`Pipeline`, `EmailRenderer`, `renderTag`, `headerRenderer`,
`footerRenderer`, `contentBlockRenderer`, `twoColumnRenderer`,
`heroRenderer`, `createComponents`, `defaultLayouts`, `minimalLayouts`.

Type-only exports: the tag/renderer/pipeline contracts from `types/`, the
atom prop types (plus deprecated `DeprecatedLinkAtomProps` and
`DeprecatedImageAtomProps` aliases), `Layouts`, and the component prop and
component types re-exported from `@llazyemail/component-types`.

## Build and tooling

- **Bundler**: [tsup](https://tsup.egoist.dev/) (esbuild-based), configured in
  `tsup.config.js`. There is no Vite or Rollup build config; Vite is only
  present transitively as the engine under Vitest.
- The config is an array of two builds sharing `entry: { index: 'src/index.ts' }`,
  sourcemaps, no minification, no splitting, `target: 'es2018'`, `outDir: 'dist'`:
  1. `cjs` + `esm` + `iife`, `platform: 'neutral'`, with declarations
     (`dts: true`) and `clean: true`. Output names are `dist/index.cjs.js`
     and `dist/index.es.js`.
  2. `iife` for `platform: 'browser'` with global name
     `newsletterLayoutsTypographyPlainJS`, output `dist/index.iife.js`,
     without cleaning or declarations.
- `dist/` therefore contains `index.cjs.js`, `index.es.js`,
  `index.iife.js`, their `.map` files, `index.d.ts`, and `index.d.cts`.
  `package.json` maps `main`/`require` to the CJS build, `module`/`import`
  to the ESM build, `browser` to the IIFE build, and `types` to
  `index.d.ts`. Only `dist` is published.
- **Tests**: Vitest (`vitest.config.ts`), Node environment, globals enabled,
  including `tests/**/*.test.ts` and `tests/**/*.test.js`. Legacy fixture
  files named `*.te-st.js` / `*.tezt.js` are not picked up.
- **Type checking**: `tsc --noEmit` with `strict: false`, covering `src`,
  `tests`, `types`, `templates`, `registry.ts`, and the config files.
- **Lint/format**: ESLint (`eslint src`) and Prettier
  (`prettier --check src/`); `npm run verify` runs format check, lint,
  typecheck, tests, and build in that order.
- **CI**: `.github/workflows/ci.yml` runs the same five steps on Node 26 for
  pushes and pull requests targeting `main`.
