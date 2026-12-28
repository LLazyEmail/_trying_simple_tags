# Examples

Small runnable scripts that show how to use `@llazyemail/simple-tags`.

## Prerequisites

```bash
npm install
npm run build
```

## Run

```bash
node examples/welcome.mjs
node examples/newsletter.mjs
```

Both print a complete HTML document to stdout. Pipe it to a file and open it in a browser:

```bash
node examples/welcome.mjs > /tmp/welcome.html
open /tmp/welcome.html
```

These examples import the built ESM bundle (`dist/index.es.js`). They are not part of the published package (`files` is `["dist"]`).
