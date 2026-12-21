import { describe, expect, test } from 'vitest';
import { RenderError } from '../src/errors';
import { EmailRenderer, renderTag } from '../src/tags/render';
import { divider, image, link, spacer } from '../src/components/atoms';
import type { Tag } from '../types/tags';

const amp = '\u0026amp;';
const lt = '\u0026lt;';
const gt = '\u0026gt;';
const quot = '\u0026quot;';

describe('tag renderers: style, id and class attributes', () => {
  test('serializes a style object into a style attribute', () => {
    expect(
      renderTag({
        kind: 'header',
        text: 'Hi',
        style: { color: 'red', 'font-size': '12px' },
      }),
    ).toBe('<h1 style="color:red;font-size:12px">Hi</h1>');
  });

  test('joins style object entries with alignment and width extras', () => {
    expect(
      renderTag({
        kind: 'header',
        text: 'Hi',
        align: 'right',
        style: { color: 'red' },
      }),
    ).toBe('<h1 style="color:red;text-align:right">Hi</h1>');
    expect(
      renderTag({
        kind: 'content',
        content: 'x',
        width: 320,
        style: { color: 'blue' },
      }),
    ).toBe('<div style="color:blue;width:320px">x</div>');
  });

  test('omits the style attribute for an empty style object', () => {
    expect(renderTag({ kind: 'footer', text: 'x', style: {} })).toBe(
      '<footer>x</footer>',
    );
  });

  test('keeps a width of 0 on a content block', () => {
    expect(renderTag({ kind: 'content', content: 'x', width: 0 })).toBe(
      '<div style="width:0px">x</div>',
    );
  });

  test('renders id and className in a stable order', () => {
    expect(
      renderTag({
        kind: 'footer',
        text: 'Bye',
        id: 'bottom',
        className: 'muted small',
      }),
    ).toBe('<footer id="bottom" class="muted small">Bye</footer>');
  });

  test('escapes quotes and brackets in id, className and style values', () => {
    const html = renderTag({
      kind: 'header',
      text: 'Hi',
      id: 'x"><b>',
      className: 'a"b',
      style: { color: 'red" onload="x' },
    });
    expect(html).toBe(
      '<h1 id="x' +
        quot +
        gt +
        lt +
        'b' +
        gt +
        '" class="a' +
        quot +
        'b" style="color:red' +
        quot +
        ' onload=' +
        quot +
        'x">Hi</h1>',
    );
    expect(html).not.toContain('"><b>');
  });

  test('escapes ampersands in footer text', () => {
    expect(renderTag({ kind: 'footer', text: 'Tom & Jerry' })).toBe(
      '<footer>Tom ' + amp + ' Jerry</footer>',
    );
  });

  test('preserves surrounding whitespace of non-blank text', () => {
    expect(renderTag({ kind: 'footer', text: '  x  ' })).toBe(
      '<footer>  x  </footer>',
    );
  });
});

describe('tag renderers: required fields', () => {
  test.each([
    [{ kind: 'header', text: '' }, '[header] text is required'],
    [{ kind: 'footer' }, '[footer] text is required'],
    [{ kind: 'footer', text: ' \t ' }, '[footer] text is required'],
    [{ kind: 'content', content: '\n' }, '[content] content is required'],
    [{ kind: 'hero', title: '   ' }, '[hero] title is required'],
  ] as [Tag, string][])('rejects blank required text %#', (tag, message) => {
    expect(() => renderTag(tag)).toThrow(RenderError);
    expect(() => renderTag(tag)).toThrow(message);
  });

  test('rejects an unsupported tag kind', () => {
    const unknown = { kind: 'banner', text: 'x' } as unknown as Tag;
    expect(() => renderTag(unknown)).toThrow(RenderError);
    expect(() => renderTag(unknown)).toThrow(
      '[tag] unsupported tag {"kind":"banner","text":"x"}',
    );
  });

  test('renderAll of an empty list is an empty string', () => {
    expect(new EmailRenderer().renderAll([])).toBe('');
  });

  test('renderAll stops at the first invalid tag', () => {
    const tags = [
      { kind: 'header', text: 'ok' },
      { kind: 'footer', text: '' },
    ] as Tag[];
    expect(() => new EmailRenderer().renderAll(tags)).toThrow(
      '[footer] text is required',
    );
  });
});

describe('two-column layout edge cases', () => {
  test('defaults the gap to 16px (8px padding per column)', () => {
    const html = renderTag({ kind: 'two-column', left: 'L', right: 'R' });
    expect(html).toContain('padding-right:8px');
    expect(html).toContain('padding-left:8px');
  });

  test('keeps a gap of 0 instead of falling back to the default', () => {
    const html = renderTag({
      kind: 'two-column',
      left: 'L',
      right: 'R',
      gap: 0,
    });
    expect(html).toContain('padding-right:0px');
    expect(html).toContain('padding-left:0px');
    expect(html).not.toContain('8px');
  });

  test('renders id, className and style on the table', () => {
    const html = renderTag({
      kind: 'two-column',
      left: 'L',
      right: 'R',
      id: 'cols',
      className: 'grid',
      style: { 'background-color': '#fff' },
    });
    expect(
      html.startsWith(
        '<table id="cols" class="grid" style="background-color:#fff;width:100%;border-collapse:collapse">',
      ),
    ).toBe(true);
  });
});

describe('hero section edge cases', () => {
  test('renders only the title when image, subtitle and align are absent', () => {
    expect(renderTag({ kind: 'hero', title: 'Launch' })).toBe(
      '<section><h1>Launch</h1></section>',
    );
  });

  test('uses an empty alt when imageAlt is missing', () => {
    expect(
      renderTag({ kind: 'hero', title: 'Launch', imageSrc: 'hero.png' }),
    ).toBe('<section><img src="hero.png" alt="" /><h1>Launch</h1></section>');
  });

  test('escapes the title, subtitle, image src and image alt', () => {
    const html = renderTag({
      kind: 'hero',
      title: '<T>',
      subtitle: 'A & B',
      imageSrc: 'a"b',
      imageAlt: '"<',
      align: 'center',
      className: 'hero',
    });
    expect(html).toBe(
      '<section class="hero" style="text-align:center"><img src="a' +
        quot +
        'b" alt="' +
        quot +
        lt +
        '" /><h1>' +
        lt +
        'T' +
        gt +
        '</h1><p>A ' +
        amp +
        ' B</p></section>',
    );
  });
});

describe('atom optional attributes', () => {
  test('divider appends extra attributes', () => {
    expect(divider({ attributes: 'data-role="sep"' })).toBe(
      '<hr style="border:0;border-top:1px solid #E5E7EB;margin:16px 0;" data-role="sep" />',
    );
  });

  test('spacer appends extra attributes and supports size 0', () => {
    expect(spacer({ size: 0, attributes: 'aria-hidden="true"' })).toBe(
      '<div style="display:block;height:0px;line-height:0px;font-size:0px;" aria-hidden="true">&nbsp;</div>',
    );
  });

  test('image renders className and extra attributes', () => {
    expect(
      image({
        src: 'a.png',
        alt: 'a',
        className: 'logo',
        attributes: 'loading="lazy"',
      }),
    ).toBe('<img src="a.png" alt="a" class="logo" loading="lazy" />');
  });

  test('link renders className and extra attributes', () => {
    expect(
      link({
        href: '/x',
        content: 'x',
        className: 'cta',
        attributes: 'data-id="1"',
      }),
    ).toBe(
      '<a href="/x" target="_blank" rel="noopener noreferrer" class="cta" data-id="1">x</a>',
    );
  });

  test('link omits rel when it is an empty string', () => {
    expect(link({ href: '/x', content: 'x', rel: '' })).toBe(
      '<a href="/x" target="_blank">x</a>',
    );
  });
});
