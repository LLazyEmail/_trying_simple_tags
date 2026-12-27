// Hero section followed by a two-column layout.
// Run: npm run build && node examples/02-hero-two-column.mjs
import typography, { renderTag } from '../dist/index.es.js';

const hero = renderTag({
  kind: 'hero',
  title: 'Spring sale',
  subtitle: 'Up to 30% off',
  imageSrc: 'https://example.com/hero.png',
  imageAlt: 'Spring flowers',
  align: 'center',
});

const columns = renderTag({
  kind: 'two-column',
  left: typography.paragraphComponent({ content: 'Left column' }),
  right: typography.paragraphComponent({ content: 'Right column' }),
  gap: 24,
  className: 'columns',
});

console.log(hero);
console.log(columns);
