import { describe, expect, test, vi } from 'vitest';
import * as api from '../src/index';
import { Pipeline } from '../src/pipeline';
import { RenderError } from '../src/errors';
import { escapeHtml, escapeAttr } from '../src/escape';
import {
  EmailRenderer,
  renderTag,
  headerRenderer,
  footerRenderer,
  contentBlockRenderer,
  twoColumnRenderer,
  heroRenderer,
} from '../src/tags/render';
import { createComponents } from '../src/components/factory';
import * as minimalLayouts from '../src/components/layouts/minimal';
import * as defaultLayouts from '../src/components/layouts/default';
import type { PipelineStep } from '../types/pipeline';
import type { Layouts } from '../src/components/factory';
import type { Tag } from '../types/tags';

describe('Pipeline composition and ordering', () => {
  test('returns the input unchanged when there are no steps', () => {
    expect(new Pipeline([]).run('  keep me  ')).toBe('  keep me  ');
  });

  test('applies a single step', () => {
    expect(new Pipeline([(value) => value + '!']).run('hi')).toBe('hi!');
  });

  test('feeds each step the previous step output, left to right', () => {
    const order: string[] = [];
    const pipeline = new Pipeline([
      (value) => {
        order.push('first');
        return value + '-1';
      },
      (value) => {
        order.push('second');
        return value + '-2';
      },
      (value) => {
        order.push('third');
        return value + '-3';
      },
    ]);
    expect(pipeline.run('x')).toBe('x-1-2-3');
    expect(order).toEqual(['first', 'second', 'third']);
  });

  test('order matters for non-commutative steps', () => {
    const trim: PipelineStep = (value) => value.trim();
    const wrap: PipelineStep = (value) => '[' + value + ']';
    expect(new Pipeline([trim, wrap]).run('  a  ')).toBe('[a]');
    expect(new Pipeline([wrap, trim]).run('  a  ')).toBe('[  a  ]');
  });

  test('passes the original input to the first step', () => {
    const spy = vi.fn((value: string) => value);
    new Pipeline([spy]).run('input');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith('input');
  });

  test('can be run repeatedly with the same result', () => {
    const pipeline = new Pipeline([(value) => value.toUpperCase()]);
    expect(pipeline.run('a')).toBe('A');
    expect(pipeline.run('b')).toBe('B');
  });

  test('composes two pipelines by concatenating their steps', () => {
    const first = new Pipeline([(value) => value.trim()]);
    const second = new Pipeline([(value) => value.toUpperCase()]);
    const combined = new Pipeline([...first.steps, ...second.steps]);
    expect(combined.run('  hi ')).toBe(second.run(first.run('  hi ')));
  });

  test('works with steps that render tags', () => {
    const pipeline = new Pipeline([
      (html) => renderTag({ kind: 'content', content: html }),
      (html) =>
        new EmailRenderer().renderAll([{ kind: 'header', text: 'T' }]) + html,
    ]);
    expect(pipeline.run('<b>body</b>')).toBe(
      '<h1>T</h1><div><b>body</b></div>',
    );
  });
});

describe('Pipeline steps reference', () => {
  test('exposes the steps array it was constructed with', () => {
    const steps: PipelineStep[] = [(value) => value];
    const pipeline = new Pipeline(steps);
    expect(pipeline.steps).toBe(steps);
  });

  test('keeps the same array reference, so later mutations are observed', () => {
    // Documented behaviour: the constructor does not copy the array.
    const steps: PipelineStep[] = [(value) => value + 'a'];
    const pipeline = new Pipeline(steps);
    expect(pipeline.run('')).toBe('a');
    steps.push((value) => value + 'b');
    expect(pipeline.run('')).toBe('ab');
    steps.length = 0;
    expect(pipeline.run('')).toBe('');
  });

  test('is isolated when constructed from a copy', () => {
    const steps: PipelineStep[] = [(value) => value + 'a'];
    const pipeline = new Pipeline([...steps]);
    steps.push((value) => value + 'b');
    expect(pipeline.run('')).toBe('a');
  });

  test('steps can be replaced through the public property', () => {
    const pipeline = new Pipeline([(value) => value + 'a']);
    pipeline.steps = [(value) => value + 'z'];
    expect(pipeline.run('')).toBe('z');
  });
});

describe('Pipeline errors', () => {
  test('propagates an error thrown by a step unchanged', () => {
    const failure = new Error('step failed');
    const pipeline = new Pipeline([
      () => {
        throw failure;
      },
    ]);
    expect(() => pipeline.run('x')).toThrow(failure);
  });

  test('does not run steps after a failing step', () => {
    const after = vi.fn((value: string) => value);
    const pipeline = new Pipeline([
      (value) => value,
      () => {
        throw new RenderError('pipeline', 'bad step');
      },
      after,
    ]);
    expect(() => pipeline.run('x')).toThrow('[pipeline] bad step');
    expect(after).not.toHaveBeenCalled();
  });

  test('throws a TypeError when steps is not iterable', () => {
    expect(() =>
      new Pipeline(null as unknown as PipelineStep[]).run('x'),
    ).toThrow(TypeError);
  });

  test('throws a TypeError when a step is not a function', () => {
    expect(() =>
      new Pipeline([42 as unknown as PipelineStep]).run('x'),
    ).toThrow(TypeError);
  });

  test('passes through a non-string value returned by a step', () => {
    const pipeline = new Pipeline([(() => 5) as unknown as PipelineStep]);
    expect(pipeline.run('x') as unknown).toBe(5);
  });
});

describe('EmailRenderer edge cases', () => {
  test('returns an empty string for an empty tag list', () => {
    expect(new EmailRenderer().renderAll([])).toBe('');
  });

  test('renders a single tag exactly like renderTag', () => {
    const tag: Tag = { kind: 'footer', text: 'Bye' };
    expect(new EmailRenderer().renderAll([tag])).toBe(renderTag(tag));
  });

  test('joins tags without a separator and preserves order', () => {
    const html = new EmailRenderer().renderAll([
      { kind: 'footer', text: 'B' },
      { kind: 'header', text: 'A' },
    ]);
    expect(html).toBe('<footer>B</footer><h1>A</h1>');
  });

  test('renders every tag kind in one pass', () => {
    const html = new EmailRenderer().renderAll([
      { kind: 'hero', title: 'Hero' },
      { kind: 'header', text: 'Head' },
      { kind: 'content', content: 'Body' },
      { kind: 'two-column', left: 'L', right: 'R' },
      { kind: 'footer', text: 'Foot' },
    ]);
    expect(
      html.startsWith(
        '<section><h1>Hero</h1></section><h1>Head</h1><div>Body</div><table',
      ),
    ).toBe(true);
    expect(html.endsWith('</table><footer>Foot</footer>')).toBe(true);
  });

  test('propagates the RenderError of the first failing tag', () => {
    expect(() =>
      new EmailRenderer().renderAll([
        { kind: 'header', text: 'ok' },
        { kind: 'content', content: '   ' },
        { kind: 'footer', text: '' },
      ]),
    ).toThrow('[content] content is required');
  });

  test('does not mutate the input array', () => {
    const tags: Tag[] = [{ kind: 'header', text: 'A' }];
    const copy = [...tags];
    new EmailRenderer().renderAll(tags);
    expect(tags).toEqual(copy);
  });

  test('separate instances behave identically', () => {
    const tags: Tag[] = [{ kind: 'header', text: 'A' }];
    expect(new EmailRenderer().renderAll(tags)).toBe(
      new EmailRenderer().renderAll(tags),
    );
  });
});

describe('renderTag dispatch and validation', () => {
  test('throws RenderError for an unsupported kind', () => {
    expect(() => renderTag({ kind: 'sidebar' } as unknown as Tag)).toThrow(
      RenderError,
    );
    expect(() => renderTag({ kind: 'sidebar' } as unknown as Tag)).toThrow(
      '[tag] unsupported tag {"kind":"sidebar"}',
    );
  });

  test('throws RenderError for a tag without a kind', () => {
    expect(() => renderTag({} as unknown as Tag)).toThrow(
      '[tag] unsupported tag {}',
    );
  });

  test.each([
    [{ kind: 'header', text: '' }, '[header] text is required'],
    [{ kind: 'header', text: '\n\t ' }, '[header] text is required'],
    [{ kind: 'footer', text: ' ' }, '[footer] text is required'],
    [{ kind: 'content', content: '' }, '[content] content is required'],
    [{ kind: 'hero', title: '  ' }, '[hero] title is required'],
  ] as Array<[Tag, string]>)(
    'rejects blank required fields: %o',
    (tag, message) => {
      expect(() => renderTag(tag)).toThrow(message);
    },
  );

  test('rejects missing required fields', () => {
    expect(() => renderTag({ kind: 'header' } as unknown as Tag)).toThrow(
      '[header] text is required',
    );
  });

  test('keeps surrounding whitespace of a non-blank value', () => {
    expect(renderTag({ kind: 'footer', text: '  x ' })).toBe(
      '<footer>  x </footer>',
    );
  });

  test('individual renderers match renderTag', () => {
    expect(headerRenderer.render({ kind: 'header', text: 'H' })).toBe(
      renderTag({ kind: 'header', text: 'H' }),
    );
    expect(footerRenderer.render({ kind: 'footer', text: 'F' })).toBe(
      renderTag({ kind: 'footer', text: 'F' }),
    );
    expect(contentBlockRenderer.render({ kind: 'content', content: 'C' })).toBe(
      renderTag({ kind: 'content', content: 'C' }),
    );
    expect(
      twoColumnRenderer.render({ kind: 'two-column', left: 'L', right: 'R' }),
    ).toBe(renderTag({ kind: 'two-column', left: 'L', right: 'R' }));
    expect(heroRenderer.render({ kind: 'hero', title: 'T' })).toBe(
      renderTag({ kind: 'hero', title: 'T' }),
    );
  });
});

describe('tag attributes and style serialization', () => {
  test('writes id, then class, then style', () => {
    expect(
      renderTag({
        kind: 'footer',
        text: 'F',
        id: 'end',
        className: 'muted',
        style: { color: 'red' },
      }),
    ).toBe('<footer id="end" class="muted" style="color:red">F</footer>');
  });

  test('omits empty id, className and empty style objects', () => {
    expect(
      renderTag({
        kind: 'footer',
        text: 'F',
        id: '',
        className: '',
        style: {},
      }),
    ).toBe('<footer>F</footer>');
  });

  test('serializes style entries in insertion order joined by semicolons', () => {
    expect(
      renderTag({
        kind: 'footer',
        text: 'F',
        style: { color: 'red', 'font-size': '12px', margin: '0' },
      }),
    ).toBe('<footer style="color:red;font-size:12px;margin:0">F</footer>');
  });

  test('appends text-align after custom styles on a header', () => {
    expect(
      renderTag({
        kind: 'header',
        text: 'H',
        style: { color: 'red' },
        align: 'right',
      }),
    ).toBe('<h1 style="color:red;text-align:right">H</h1>');
  });

  test('renders width 0 for a content block', () => {
    expect(renderTag({ kind: 'content', content: 'C', width: 0 })).toBe(
      '<div style="width:0px">C</div>',
    );
  });

  test('escapes id, className and style values', () => {
    expect(
      renderTag({
        kind: 'footer',
        text: 'F',
        id: '<x>',
        className: 'a"b&c',
        style: { 'font-family': '"Arial"' },
      }),
    ).toBe(
      '<footer id="&lt;x&gt;" class="a&quot;b&amp;c" style="font-family:&quot;Arial&quot;">F</footer>',
    );
  });

  test('escapes header and footer text but not content block HTML', () => {
    expect(renderTag({ kind: 'header', text: 'a & <b> "c" \'d\'' })).toBe(
      "<h1>a &amp; &lt;b&gt; &quot;c&quot; 'd'</h1>",
    );
    expect(renderTag({ kind: 'content', content: '<b>&</b>' })).toBe(
      '<div><b>&</b></div>',
    );
  });
});

describe('two-column and hero edge cases', () => {
  test('uses a default gap of 16 (8px padding per side)', () => {
    const html = renderTag({ kind: 'two-column', left: 'L', right: 'R' });
    expect(html).toBe(
      '<table style="width:100%;border-collapse:collapse"><tr>' +
        '<td style="width:50%;vertical-align:top;padding-right:8px">L</td>' +
        '<td style="width:50%;vertical-align:top;padding-left:8px">R</td>' +
        '</tr></table>',
    );
  });

  test('supports a zero gap and odd gaps', () => {
    expect(
      renderTag({ kind: 'two-column', left: '', right: '', gap: 0 }),
    ).toContain('padding-right:0px');
    expect(
      renderTag({ kind: 'two-column', left: '', right: '', gap: 5 }),
    ).toContain('padding-left:2.5px');
  });

  test('inserts column HTML without escaping', () => {
    const html = renderTag({
      kind: 'two-column',
      left: '<p>L</p>',
      right: '<p>R</p>',
    });
    expect(html).toContain('><p>L</p></td>');
    expect(html).toContain('><p>R</p></td>');
  });

  test('renders a hero with only a title', () => {
    expect(renderTag({ kind: 'hero', title: 'T' })).toBe(
      '<section><h1>T</h1></section>',
    );
  });

  test('escapes the hero image source and defaults the alt text', () => {
    expect(renderTag({ kind: 'hero', title: 'T', imageSrc: 'a&b"c' })).toBe(
      '<section><img src="a&amp;b&quot;c" alt="" /><h1>T</h1></section>',
    );
  });

  test('omits an empty subtitle and escapes a present one', () => {
    expect(renderTag({ kind: 'hero', title: 'T', subtitle: '' })).toBe(
      '<section><h1>T</h1></section>',
    );
    expect(renderTag({ kind: 'hero', title: 'T', subtitle: '<s>' })).toBe(
      '<section><h1>T</h1><p>&lt;s&gt;</p></section>',
    );
  });

  test('combines hero alignment with custom styles', () => {
    expect(
      renderTag({
        kind: 'hero',
        title: 'T',
        align: 'left',
        style: { padding: '4px' },
      }),
    ).toBe('<section style="padding:4px;text-align:left"><h1>T</h1></section>');
  });
});

describe('escapeHtml', () => {
  test('escapes the four HTML-significant characters', () => {
    expect(escapeHtml('&<>"')).toBe('&amp;&lt;&gt;&quot;');
  });

  test('escapes ampersands first so entities are not double-broken', () => {
    expect(escapeHtml('&lt;')).toBe('&amp;lt;');
  });

  test('leaves single quotes and plain text unchanged', () => {
    expect(escapeHtml("it's fine")).toBe("it's fine");
    expect(escapeHtml('')).toBe('');
  });

  test('escapeAttr is the same function', () => {
    expect(escapeAttr).toBe(escapeHtml);
  });
});

describe('RenderError', () => {
  test('is an Error subclass that keeps its tag name', () => {
    const error = new RenderError('hero', 'title is required');
    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(RenderError);
    expect(error.tagName).toBe('hero');
    expect(error.name).toBe('RenderError');
    expect(String(error)).toBe('RenderError: [hero] title is required');
  });
});

describe('component factory and layouts', () => {
  test('minimal layouts produce plain semantic markup', () => {
    const minimal = createComponents(minimalLayouts as Layouts);
    expect(minimal.italic({ content: 'i' })).toBe('<em>i</em>');
    expect(minimal.strong({ content: 's' })).toBe('<b>s</b>');
    expect(minimal.paragraph({ content: 'p' })).toBe('<p>p</p>');
    expect(minimal.image({ src: 'a.png', altText: 'a' })).toBe(
      '<img src="a.png" alt="a" />',
    );
    expect(minimal.title({ content: 't' })).toBe('<h1>t</h1>');
  });

  test('default layouts match the built-in components', () => {
    const defaults = createComponents(defaultLayouts as Layouts);
    expect(defaults.italic({ content: 'i' })).toBe(
      api.default.italicComponent({ content: 'i' }),
    );
    expect(defaults.paragraph({ content: 'p' })).toBe(
      api.default.paragraphComponent({ content: 'p' }),
    );
    expect(defaults.heading({ content: 'h' })).toBe(
      api.default.headingComponent({ content: 'h' }),
    );
  });

  test('exposes the nine factory components', () => {
    expect(Object.keys(createComponents(minimalLayouts as Layouts))).toEqual([
      'italic',
      'link',
      'list',
      'listItem',
      'paragraph',
      'strong',
      'image',
      'heading',
      'title',
    ]);
  });

  test('fails with a TypeError when a layout is missing', () => {
    const broken = createComponents({} as Layouts);
    expect(() => broken.italic({ content: 'i' })).toThrow(TypeError);
  });
});

describe('public API exports', () => {
  test('exports the runtime API', () => {
    for (const name of [
      'atoms',
      'text',
      'link',
      'image',
      'spacer',
      'divider',
      'RenderError',
      'Pipeline',
      'EmailRenderer',
      'renderTag',
      'headerRenderer',
      'footerRenderer',
      'contentBlockRenderer',
      'twoColumnRenderer',
      'heroRenderer',
      'createComponents',
      'defaultLayouts',
      'minimalLayouts',
    ]) {
      expect(api, name).toHaveProperty(name);
    }
    expect(typeof api.default).toBe('object');
  });

  test('named exports are the same implementations as the internal modules', () => {
    expect(api.Pipeline).toBe(Pipeline);
    expect(api.RenderError).toBe(RenderError);
    expect(api.EmailRenderer).toBe(EmailRenderer);
    expect(api.renderTag).toBe(renderTag);
    expect(api.createComponents).toBe(createComponents);
  });

  test('default export lists every typography component plus atoms', () => {
    expect(Object.keys(api.default)).toEqual([
      'headingComponent',
      'imageComponent',
      'imageLinkedComponent',
      'italicComponent',
      'linkComponent',
      'listComponent',
      'listItemComponent',
      'titleComponent',
      'mainTitleImageComponent',
      'paragraphComponent',
      'paragraphComponentUpdated',
      'strongComponent',
      'subtitleComponent',
      'separatorComponent',
      'buttonComponent',
      'atoms',
    ]);
  });

  test('layout namespaces expose the nine layout functions', () => {
    const names = [
      'italicLayout',
      'linkLayout',
      'listLayout',
      'listItemLayout',
      'paragraphLayout',
      'strongLayout',
      'imageLayout',
      'headingLayout',
      'titleLayout',
    ];
    for (const name of names) {
      expect(typeof (api.defaultLayouts as Record<string, unknown>)[name]).toBe(
        'function',
      );
      expect(typeof (api.minimalLayouts as Record<string, unknown>)[name]).toBe(
        'function',
      );
    }
  });
});
