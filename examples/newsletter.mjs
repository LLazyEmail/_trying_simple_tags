/**
 * Runnable example: short newsletter-style section using the structured tag API.
 *
 * Run after building:
 *   npm run build
 *   node examples/newsletter.mjs
 */
import { EmailRenderer, renderTag } from '../dist/index.es.js';

const renderer = new EmailRenderer();

const tags = [
  {
    kind: 'hero',
    title: 'This week in email',
    subtitle: 'Tips, patterns, and one new component',
    imageSrc: 'https://via.placeholder.com/600x200',
    imageAlt: 'Newsletter header',
  },
  {
    kind: 'content',
    content: '<p>Here is a short update you can drop into any template.</p>',
  },
  {
    kind: 'two-column',
    left: '<strong>Left</strong><br>A product tip.',
    right: '<strong>Right</strong><br>A design tip.',
    gap: 24,
  },
  {
    kind: 'footer',
    text: 'You received this because you opted in. Unsubscribe anytime.',
  },
];

const body = renderer.renderAll(tags);

const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Newsletter</title></head>
<body style="font-family:system-ui,sans-serif;max-width:640px;margin:40px auto">
${body}
</body>
</html>`;

console.log(html);
