// Compose a full email snippet with EmailRenderer.renderAll and a Pipeline.
// Run: npm run build && node examples/04-render-all-email.mjs
import {
  EmailRenderer,
  Pipeline,
  RenderError,
  renderTag,
} from '../dist/index.es.js';

const renderer = new EmailRenderer();

const html = renderer.renderAll([
  { kind: 'header', text: 'Hello, Ada', align: 'left' },
  {
    kind: 'hero',
    title: 'Your June recap',
    subtitle: 'Three stories worth reading',
  },
  {
    kind: 'two-column',
    left: renderTag({ kind: 'content', content: '<p>Story one</p>' }),
    right: renderTag({ kind: 'content', content: '<p>Story two</p>' }),
  },
  { kind: 'content', content: '<p>See you next month.</p>', width: 600 },
  { kind: 'footer', text: 'Unsubscribe any time' },
]);

const pipeline = new Pipeline([
  (value) => value.replaceAll('><', '>\n<'),
  (value) => `<body>\n${value}\n</body>`,
]);

console.log(pipeline.run(html));

try {
  renderer.renderAll([{ kind: 'header', text: '   ' }]);
} catch (error) {
  console.log(
    'error:',
    error instanceof RenderError,
    error.tagName ?? error.name,
    '-',
    error.message,
  );
}
