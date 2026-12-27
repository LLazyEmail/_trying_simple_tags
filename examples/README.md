# Examples

Small, self-contained scripts that show how to use `@llazyemail/simple-tags`.
They are plain ES modules that import the built package from
`../dist/index.es.js`, so build first:

```sh
NODE_AUTH_TOKEN="$(gh auth token)" npm ci   # @llazyemail/component-types is private
npm run build
```

| Example                                                      | Shows                                                                                                                                  | Run                                        |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| [`01-basic-tags.mjs`](./01-basic-tags.mjs)                   | Typography components (`paragraphComponent`, `linkComponent`) and single tags (`header`, `content`, `footer`) via `renderTag`          | `node examples/01-basic-tags.mjs`          |
| [`02-hero-two-column.mjs`](./02-hero-two-column.mjs)         | A `hero` section with image and subtitle, then a `two-column` layout whose cells are rendered paragraphs                               | `node examples/02-hero-two-column.mjs`     |
| [`03-styles-and-escaping.mjs`](./03-styles-and-escaping.mjs) | `id`, `className` and `style` objects, HTML escaping of tag text and attributes, and the `atoms` (`text`, `spacer`)                    | `node examples/03-styles-and-escaping.mjs` |
| [`04-render-all-email.mjs`](./04-render-all-email.mjs)       | `EmailRenderer.renderAll` composing a full email snippet, a `Pipeline` formatting it, and the `RenderError` thrown for an empty header | `node examples/04-render-all-email.mjs`    |

Run all of them:

```sh
for f in examples/*.mjs; do echo "== $f"; node "$f"; done
```

## Expected output

`01-basic-tags.mjs`:

```text
paragraph: <div dir="ltr" style="text-align: justify;">
    <span style="font-size:16px"><span style="font-family:trebuchet ms,lucida grande,lucida sans unicode,lucida sans,tahoma,sans-serif">
    Hello
    </span></span></div>
link: <a href="https://example.com" target="_blank" style="mso-line-height-rule: exactly;-ms-text-size-adjust: 100%;-webkit-text-size-adjust: 100%;color: #111111;font-weight: bold;text-decoration: underline;">Read</a>
header: <h1 style="text-align:center">Weekly digest</h1>
content: <div style="width:600px"><p>Body copy</p></div>
footer: <footer>You subscribed</footer>
```

`02-hero-two-column.mjs`:

```text
<section style="text-align:center"><img src="https://example.com/hero.png" alt="Spring flowers" /><h1>Spring sale</h1><p>Up to 30% off</p></section>
<table class="columns" style="width:100%;border-collapse:collapse"><tr><td style="width:50%;vertical-align:top;padding-right:12px"><div dir="ltr" style="text-align: justify;">
    <span style="font-size:16px"><span style="font-family:trebuchet ms,lucida grande,lucida sans unicode,lucida sans,tahoma,sans-serif">
    Left column
    </span></span></div></td><td style="width:50%;vertical-align:top;padding-left:12px"><div dir="ltr" style="text-align: justify;">
    <span style="font-size:16px"><span style="font-family:trebuchet ms,lucida grande,lucida sans unicode,lucida sans,tahoma,sans-serif">
    Right column
    </span></span></div></td></tr></table>
```

`03-styles-and-escaping.mjs`:

```text
styled header: <h1 id="promo" class="title" style="color:#ff6600;font-size:24px">Tips &amp; tricks</h1>
escaped hero: <section><img src="https://example.com/a.png?x=1&amp;y=2" alt="&quot;quoted&quot; alt" /><h1>&lt;script&gt;alert(1)&lt;/script&gt;</h1></section>
atom text: <span class="muted" style="color:#666666">Small print</span>
atom spacer: <div style="display:block;height:16px;line-height:16px;font-size:16px;">&nbsp;</div>
```

`04-render-all-email.mjs`:

```text
<body>
<h1 style="text-align:left">Hello, Ada</h1>
<section>
<h1>Your June recap</h1>
<p>Three stories worth reading</p>
</section>
<table style="width:100%;border-collapse:collapse">
<tr>
<td style="width:50%;vertical-align:top;padding-right:8px">
<div>
<p>Story one</p>
</div>
</td>
<td style="width:50%;vertical-align:top;padding-left:8px">
<div>
<p>Story two</p>
</div>
</td>
</tr>
</table>
<div style="width:600px">
<p>See you next month.</p>
</div>
<footer>Unsubscribe any time</footer>
</body>
error: true header - [header] text is required
```

## Smoke test

[`tests/examples.test.ts`](../tests/examples.test.ts) runs every `examples/*.mjs`
file with `node` and checks that it exits cleanly and prints the expected output,
so a change in `src/` that breaks an example fails `npm test`. The test builds
`dist/` first when it is missing. It also checks that `npm pack --dry-run`
does not include `examples/`.

These files are for the repository only: `files` in `package.json` lists
`dist`, so `examples/` is not included in the published package.
