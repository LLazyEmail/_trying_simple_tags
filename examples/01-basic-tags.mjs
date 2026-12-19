// Basic tag rendering: typography components and single structured tags.
// Run: npm run build && node examples/01-basic-tags.mjs
import typography, { renderTag } from '../dist/index.es.js';

console.log('paragraph:', typography.paragraphComponent({ content: 'Hello' }));
console.log(
  'link:',
  typography.linkComponent({ href: 'https://example.com', content: 'Read' }),
);

console.log(
  'header:',
  renderTag({ kind: 'header', text: 'Weekly digest', align: 'center' }),
);
console.log(
  'content:',
  renderTag({ kind: 'content', content: '<p>Body copy</p>', width: 600 }),
);
console.log('footer:', renderTag({ kind: 'footer', text: 'You subscribed' }));
