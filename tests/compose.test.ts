import { describe, expect, it } from 'vitest';
import { composeEmail } from '../src/compose';

describe('composeEmail', () => {
  it('renders title + paragraph + button', () => {
    const html = composeEmail([
      { type: 'title', content: 'Hello' },
      { type: 'paragraph', content: 'Welcome.' },
      { type: 'button', content: 'Start', href: 'https://example.com' },
    ]);

    expect(html).toContain('Hello');
    expect(html).toContain('Welcome.');
    expect(html).toContain('Start');
    expect(html).toContain('https://example.com');
  });

  it('can include structured tags', () => {
    const html = composeEmail([
      {
        type: 'tags',
        tags: [{ kind: 'footer', text: 'Footer text' }],
      },
    ]);

    expect(html).toContain('Footer text');
    expect(html).toContain('<footer');
  });
});
