// Custom styles and attributes, and how user text is escaped.
// Run: npm run build && node examples/03-styles-and-escaping.mjs
import { atoms, renderTag } from '../dist/index.es.js';

console.log(
  'styled header:',
  renderTag({
    kind: 'header',
    id: 'promo',
    className: 'title',
    text: 'Tips & tricks',
    style: { color: '#ff6600', 'font-size': '24px' },
  }),
);

console.log(
  'escaped hero:',
  renderTag({
    kind: 'hero',
    title: '<script>alert(1)</script>',
    imageSrc: 'https://example.com/a.png?x=1&y=2',
    imageAlt: '"quoted" alt',
  }),
);

console.log(
  'atom text:',
  atoms.text({
    tag: 'span',
    content: 'Small print',
    style: 'color:#666666',
    className: 'muted',
  }),
);
console.log('atom spacer:', atoms.spacer({ size: 16 }));
