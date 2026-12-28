import typography from './components';
import { EmailRenderer } from './tags/render';
import type { Tag } from '../types';

export interface ComposeSection {
  type: 'title' | 'paragraph' | 'button' | 'link' | 'tags';
  content?: string;
  href?: string;
  tags?: Tag[];
}

/**
 * Small convenience for the most common email patterns.
 * Prefer the individual components or EmailRenderer when you need full control.
 */
export function composeEmail(sections: ComposeSection[]): string {
  const renderer = new EmailRenderer();
  const parts: string[] = [];

  for (const section of sections) {
    switch (section.type) {
      case 'title':
        parts.push(
          typography.titleComponent({ content: section.content ?? '' }),
        );
        break;
      case 'paragraph':
        parts.push(
          typography.paragraphComponent({ content: section.content ?? '' }),
        );
        break;
      case 'button':
        parts.push(
          typography.buttonComponent({
            content: section.content ?? '',
            href: section.href ?? '#',
          }),
        );
        break;
      case 'link':
        parts.push(
          typography.linkComponent({
            content: section.content ?? '',
            href: section.href ?? '#',
          }),
        );
        break;
      case 'tags':
        if (section.tags) {
          parts.push(renderer.renderAll(section.tags));
        }
        break;
      default: {
        const _exhaustive: never = section.type;
        throw new Error(`Unknown section type: ${_exhaustive}`);
      }
    }
  }

  return parts.join('');
}
