import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import ts from 'typescript';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import * as api from '../src/index';
import type { Tag } from '../src/index';

// Built modules are loaded dynamically, so describe their runtime shape loosely.
type RuntimeModule = Record<string, any>;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(
  fs.readFileSync(path.join(root, 'package.json'), 'utf8'),
);

const componentRoots = {
  headingComponent: 'h3',
  imageComponent: 'p',
  imageLinkedComponent: 'p',
  italicComponent: 'i',
  linkComponent: 'a',
  listComponent: 'ul',
  listItemComponent: 'li',
  titleComponent: 'h1',
  mainTitleImageComponent: 'p',
  paragraphComponent: 'div',
  paragraphComponentUpdated: 'div',
  strongComponent: 'strong',
  subtitleComponent: 'p',
  separatorComponent: 'div',
  buttonComponent: 'a',
} as const;

const componentNames = Object.keys(componentRoots) as Array<
  keyof typeof componentRoots
>;
const atomNames = ['text', 'link', 'image', 'spacer', 'divider'] as const;
const layoutNames = [
  'headingLayout',
  'imageLayout',
  'italicLayout',
  'linkLayout',
  'listItemLayout',
  'listLayout',
  'paragraphLayout',
  'strongLayout',
  'titleLayout',
];

const props = Object.freeze({
  content: 'Contract content',
  href: 'https://example.com/page',
  src: 'https://example.com/image.png',
  altText: 'Contract image',
});

const tags: Tag[] = [
  { kind: 'header', text: 'Header', align: 'center', id: 'intro' },
  { kind: 'content', content: '<p>Body</p>', width: 600 },
  { kind: 'two-column', left: '<p>Left</p>', right: '<p>Right</p>', gap: 0 },
  { kind: 'hero', title: 'Hero' },
  {
    kind: 'hero',
    title: 'Full hero',
    subtitle: 'Subtitle',
    imageSrc: 'https://example.com/hero.png',
    imageAlt: 'Hero image',
  },
  { kind: 'footer', text: 'Footer' },
];

function renderComponent(
  mod: RuntimeModule,
  name: keyof typeof componentRoots,
): string {
  const content =
    name === 'listComponent' ? '<li>Contract content</li>' : props.content;
  return mod.default[name]({ ...props, content });
}

function renderAtom(
  mod: RuntimeModule,
  name: (typeof atomNames)[number],
): string {
  switch (name) {
    case 'text':
      return mod.text({ content: props.content });
    case 'link':
      return mod.link({ content: props.content, href: props.href });
    case 'image':
      return mod.image({ src: props.src, alt: props.altText });
    case 'spacer':
      return mod.spacer({ size: 0 });
    case 'divider':
      return mod.divider();
  }
}

const voidElements = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'source',
  'track',
  'wbr',
]);

interface Element {
  tag: string;
  parent: string | null;
  depth: number;
}

function expectValidHtml(html: string): Element[] {
  expect(typeof html).toBe('string');
  expect(html.trim().length).toBeGreaterThan(0);
  expect(html).not.toMatch(/\bundefined\b|\bNaN\b|\[object Object\]/);

  const stack: string[] = [];
  const elements: Element[] = [];
  let roots = 0;
  const remainder = html.replace(/<!--[\s\S]*?-->|<[^>]*>/g, (token) => {
    if (token.startsWith('<!--')) return '';
    const closing = /^<\/([a-z][a-z0-9]*)\s*>$/i.exec(token);
    if (closing) {
      expect(stack.pop(), 'Unexpected closing tag ' + token).toBe(
        closing[1].toLowerCase(),
      );
      return '';
    }

    const opening = /^<([a-z][a-z0-9]*)((?:\s+[^<>]*)?)\s*\/?>$/i.exec(token);
    expect(opening, 'Malformed tag ' + token).not.toBeNull();
    if (!opening) return '';
    const tag = opening[1].toLowerCase();
    const attributes = opening[2].trim().replace(/\/$/, '').trim();
    const seen = new Set<string>();
    const attributePattern =
      /([a-z_:][-a-z0-9_:.]*)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>]+))?(?=\s|$)/gi;
    let consumed = 0;
    for (const match of attributes.matchAll(attributePattern)) {
      expect(attributes.slice(consumed, match.index).trim()).toBe('');
      const attribute = match[1].toLowerCase();
      expect(seen.has(attribute), 'Duplicate attribute ' + attribute).toBe(
        false,
      );
      seen.add(attribute);
      consumed = match.index! + match[0].length;
    }
    expect(
      attributes.slice(consumed).trim(),
      'Malformed attributes in ' + token,
    ).toBe('');

    if (stack.length === 0) roots++;
    elements.push({
      tag,
      parent: stack.length ? stack[stack.length - 1] : null,
      depth: stack.length,
    });
    if (!voidElements.has(tag)) stack.push(tag);
    return '';
  });

  expect(stack, 'Unclosed elements').toEqual([]);
  expect(remainder).not.toMatch(/[<>]/);
  expect(roots).toBeGreaterThan(0);
  return elements;
}

describe('public API and component export contracts', () => {
  const source = api as unknown as RuntimeModule;

  test('exposes the supported runtime functions and classes', () => {
    for (const name of [
      'EmailRenderer',
      'Pipeline',
      'RenderError',
      'createComponents',
      'renderTag',
    ]) {
      expect(typeof source[name], name).toBe('function');
    }
    for (const name of [
      'headerRenderer',
      'footerRenderer',
      'contentBlockRenderer',
      'twoColumnRenderer',
      'heroRenderer',
    ]) {
      expect(typeof source[name].render, name).toBe('function');
    }
  });

  test('default export contains every supported typography component', () => {
    expect(Object.keys(api.default)).toEqual(
      expect.arrayContaining([...componentNames, 'atoms']),
    );
    for (const name of componentNames) {
      expect(typeof source.default[name], name).toBe('function');
    }
  });

  test('named atom exports are identical to the default component collection', () => {
    expect(api.default.atoms).toBe(api.atoms);
    expect(Object.keys(api.atoms).sort()).toEqual([...atomNames].sort());
    for (const name of atomNames) {
      expect(source[name]).toBe(api.atoms[name]);
    }
  });

  test('factory creates independent components using the supplied layouts', () => {
    const created = api.createComponents(api.defaultLayouts);
    expect(Object.keys(api.defaultLayouts).sort()).toEqual(layoutNames);
    expect(Object.keys(created).sort()).toEqual(
      layoutNames.map((name) => name.replace(/Layout$/, '')).sort(),
    );
    for (const component of Object.values(created)) {
      expect(typeof component).toBe('function');
    }
    const custom = api.createComponents({
      ...api.defaultLayouts,
      paragraphLayout: ({ content }) => '<section>' + content + '</section>',
    });
    expect(custom.paragraph({ content: 'Custom' })).toBe(
      '<section>Custom</section>',
    );
    expect(created.paragraph({ content: 'Custom' })).toBe(
      api.default.paragraphComponent({ content: 'Custom' }),
    );
  });

  test('public error and pipeline classes preserve their contracts', () => {
    const error = new api.RenderError('header', 'could not render');
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('RenderError');
    expect(error.tagName).toBe('header');
    expect(error.message).toContain('could not render');

    const paragraph = api.default.paragraphComponent({ content: 'Pipeline' });
    const pipeline: api.IPipeline = new api.Pipeline([
      (html) => '<section>' + html + '</section>',
      (html) => '<article>' + html + '</article>',
    ]);
    expect(pipeline.run(paragraph)).toBe(
      '<article><section>' + paragraph + '</section></article>',
    );
    expectValidHtml(pipeline.run(paragraph));
  });

  test('every rendered component and atom returns an HTML string', () => {
    for (const name of componentNames) {
      const html: api.HtmlString = renderComponent(source, name);
      expect(typeof html).toBe('string');
    }
    for (const name of atomNames) {
      expect(typeof renderAtom(source, name)).toBe('string');
    }
  });
});

describe('packaging and distribution contracts', () => {
  let temp: string;
  let staged: string;
  let installed: string;
  let consumer: string;
  let esm: RuntimeModule;
  let cjs: RuntimeModule;
  let cjsWithInterop: RuntimeModule;
  let browser: RuntimeModule;
  let packed: {
    name: string;
    version: string;
    files: Array<{ path: string; size: number }>;
  };

  const targets = (value: unknown): string[] => {
    if (typeof value === 'string') return [value];
    if (value && typeof value === 'object')
      return Object.values(value).flatMap(targets);
    return [];
  };
  const normalize = (file: string) => file.replace(/^\.\//, '');

  beforeAll(async () => {
    temp = fs.mkdtempSync(path.join(os.tmpdir(), 'simple-tags-contract-'));
    staged = path.join(temp, 'package');
    consumer = path.join(temp, 'consumer');
    fs.mkdirSync(staged, { recursive: true });

    // CI runs tests before building, so create a fresh build without changing dist/.
    const excluded = new Set(['.git', 'node_modules', 'dist', 'coverage']);
    for (const entry of fs.readdirSync(root)) {
      if (excluded.has(entry) || entry === '.npmrc') continue;
      fs.cpSync(path.join(root, entry), path.join(staged, entry), {
        recursive: true,
        filter: (file) => !file.endsWith('.log'),
      });
    }

    const outputDir = path.join(staged, 'dist');
    execFileSync(
      process.execPath,
      [
        fs.realpathSync(path.join(root, 'node_modules', '.bin', 'tsup')),
        '--out-dir',
        outputDir,
        '--silent',
      ],
      { cwd: root, stdio: 'pipe', timeout: 60000 },
    );

    const output = execFileSync(
      'npm',
      ['pack', '--dry-run', '--json', '--ignore-scripts', '--offline'],
      {
        cwd: staged,
        encoding: 'utf8',
        timeout: 60000,
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    const parsed = JSON.parse(output);
    packed = Array.isArray(parsed)
      ? parsed[0]
      : (Object.values(parsed)[0] as typeof packed);

    installed = path.join(
      consumer,
      'node_modules',
      ...manifest.name.split('/'),
    );
    fs.mkdirSync(installed, { recursive: true });
    for (const file of packed.files) {
      const target = path.join(installed, file.path);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(path.join(staged, file.path), target);
    }
    for (const dependency of Object.keys(manifest.dependencies)) {
      const target = path.join(
        consumer,
        'node_modules',
        ...dependency.split('/'),
      );
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.symlinkSync(
        fs.realpathSync(path.join(root, 'node_modules', dependency)),
        target,
        'dir',
      );
    }
    fs.writeFileSync(
      path.join(consumer, 'package.json'),
      JSON.stringify({ type: 'module' }),
    );

    const resolver = path.join(consumer, 'resolve.mjs');
    fs.writeFileSync(
      resolver,
      'console.log(import.meta.resolve(' +
        JSON.stringify(manifest.name) +
        '));\n',
    );
    const resolvedEsm = execFileSync(process.execPath, [resolver], {
      cwd: consumer,
      encoding: 'utf8',
    }).trim();
    esm = await import(/* @vite-ignore */ resolvedEsm);

    // Evaluate the CommonJS artifact as CommonJS independently of its double extension.
    const requireFromConsumer = createRequire(
      path.join(consumer, 'consumer.cjs'),
    );
    const cjsFile = requireFromConsumer.resolve(manifest.name);
    const commonJsCopy = path.join(
      path.dirname(cjsFile),
      'contract-loader.cjs',
    );
    fs.copyFileSync(cjsFile, commonJsCopy);
    try {
      cjs = requireFromConsumer(commonJsCopy);
    } finally {
      fs.rmSync(commonJsCopy, { force: true });
    }

    // CommonJS bundlers can unwrap ESM-only dependencies. Supply that interop
    // to compare every CommonJS renderer without relying on native Node loading.
    const stringifyAttributes = await import('stringify-attributes');
    const commonJsModule = { exports: {} as RuntimeModule };
    const nativeRequire = createRequire(path.join(installed, 'package.json'));
    const wrapper = new vm.Script(
      '(function(exports, require, module, __filename, __dirname) {\n' +
        fs.readFileSync(cjsFile, 'utf8') +
        '\n})',
      { filename: cjsFile },
    ).runInThisContext();
    wrapper(
      commonJsModule.exports,
      (id: string) =>
        id === 'stringify-attributes'
          ? stringifyAttributes.default
          : nativeRequire(id),
      commonJsModule,
      cjsFile,
      path.dirname(cjsFile),
    );
    cjsWithInterop = commonJsModule.exports;

    const context = vm.createContext({});
    vm.runInContext(
      fs.readFileSync(
        path.join(installed, normalize(manifest.browser)),
        'utf8',
      ),
      context,
    );
    browser = context.newsletterLayoutsTypographyPlainJS;
  }, 120000);

  afterAll(() => {
    if (temp) fs.rmSync(temp, { recursive: true, force: true });
  });

  test('packages the distribution and required metadata only', () => {
    expect(packed.name).toBe(manifest.name);
    expect(packed.version).toBe(manifest.version);
    expect(manifest.private).not.toBe(true);
    const files = packed.files.map((file) => file.path).sort();
    expect(files).toEqual(
      expect.arrayContaining(['LICENSE', 'README.md', 'package.json']),
    );
    const metadata = new Set(['LICENSE', 'README.md', 'package.json']);
    expect(
      files.filter((file) => !metadata.has(file) && !file.startsWith('dist/')),
    ).toEqual([]);
    for (const file of packed.files) {
      expect(file.size, file.path).toBeGreaterThan(0);
    }
  });

  test('every legacy and conditional entry point is included in the package', () => {
    const files = new Set(packed.files.map((file) => file.path));
    const conditions = manifest.exports['.'];
    expect(Object.keys(manifest.exports)).toEqual(['.']);
    expect(Object.keys(conditions)[0]).toBe('types');
    expect(conditions.import).toBe('./' + normalize(manifest.module));
    expect(conditions.require).toBe('./' + normalize(manifest.main));
    expect(conditions.browser).toBe('./' + normalize(manifest.browser));
    expect(conditions.types).toBe('./' + normalize(manifest.types));

    for (const target of targets(manifest.exports)) {
      expect(target).toMatch(/^\.\/dist\//);
      expect(target.split('/')).not.toContain('..');
    }
    for (const target of [
      manifest.main,
      manifest.module,
      manifest.browser,
      manifest.types,
      ...targets(manifest.exports),
    ]) {
      const file = normalize(target);
      expect(files.has(file), file).toBe(true);
      expect(fs.statSync(path.join(installed, file)).isFile()).toBe(true);
    }
  });

  test('published source maps reference existing source files', () => {
    for (const entry of [manifest.main, manifest.module, manifest.browser]) {
      const file = path.join(installed, normalize(entry));
      const code = fs.readFileSync(file, 'utf8');
      const reference = /\/\/# sourceMappingURL=(\S+)\s*$/.exec(
        code.trimEnd() + '\n',
      );
      expect(reference, entry).not.toBeNull();
      const mapPath = reference![1];
      expect(packed.files.map((item) => item.path)).toContain(
        path.posix.join(path.posix.dirname(normalize(entry)), mapPath),
      );
      const map = JSON.parse(
        fs.readFileSync(path.resolve(path.dirname(file), mapPath), 'utf8'),
      );
      expect(map.version).toBe(3);
      expect(map.sources.length).toBeGreaterThan(0);
      for (const source of map.sources) {
        const resolved = path.resolve(
          staged,
          path.dirname(normalize(entry)),
          source,
        );
        expect(fs.existsSync(resolved), source).toBe(true);
      }
    }
  });

  test('ESM, CommonJS, and browser bundles expose the source runtime API', () => {
    const expected = Object.keys(api).sort();
    const cjsNames = Object.keys(cjs)
      .filter((name) => name !== '__esModule')
      .sort();
    expect(Object.keys(esm).sort()).toEqual(expected);
    expect(cjsNames).toEqual(expected);
    expect(
      Object.keys(browser)
        .filter((name) => name !== '__esModule')
        .sort(),
    ).toEqual(expected);
    for (const mod of [esm, cjs, browser]) {
      for (const name of expected) {
        expect(typeof mod[name], name).toBe(
          typeof (api as RuntimeModule)[name],
        );
      }
      expect(Object.keys(mod.default).sort()).toEqual(
        Object.keys(api.default).sort(),
      );
      expect(Object.keys(mod.defaultLayouts).sort()).toEqual(
        Object.keys(api.defaultLayouts).sort(),
      );
      for (const name of atomNames) {
        expect(mod[name]).toBe(mod.atoms[name]);
      }
      expect(mod.default.atoms).toBe(mod.atoms);
    }
  });

  test('all distribution formats render the same HTML as the source', () => {
    for (const mod of [esm, cjsWithInterop, browser]) {
      for (const name of componentNames) {
        const html = renderComponent(mod, name);
        expect(html, name).toBe(renderComponent(api, name));
        expectValidHtml(html);
      }
      for (const name of atomNames) {
        expect(renderAtom(mod, name), name).toBe(renderAtom(api, name));
      }
      expect(new mod.EmailRenderer().renderAll(tags)).toBe(
        new api.EmailRenderer().renderAll(tags),
      );
    }
  });

  test('CommonJS renders self-contained components with its default dependency loading', () => {
    for (const name of ['italicComponent', 'listComponent'] as const) {
      expect(renderComponent(cjs, name)).toBe(renderComponent(api, name));
    }
    for (const name of atomNames) {
      expect(renderAtom(cjs, name), name).toBe(renderAtom(api, name));
    }
    expect(new cjs.EmailRenderer().renderAll(tags)).toBe(
      new api.EmailRenderer().renderAll(tags),
    );
  });

  test('bundle dependencies are limited to declared runtime dependencies', () => {
    for (const entry of [manifest.main, manifest.module, manifest.browser]) {
      const file = path.join(installed, normalize(entry));
      const { importedFiles } = ts.preProcessFile(
        fs.readFileSync(file, 'utf8'),
        true,
        true,
      );
      for (const item of importedFiles) {
        expect(
          Object.keys(manifest.dependencies),
          entry + ' imports ' + item.fileName,
        ).toContain(item.fileName);
      }
    }
  });

  test.each(['index.d.ts', 'index.d.cts'])(
    '%s matches the runtime exports',
    (declaration) => {
      const file = path.join(installed, 'dist', declaration);
      expect(packed.files.map((item) => item.path)).toContain(
        'dist/' + declaration,
      );
      const program = ts.createProgram([file], {
        module: ts.ModuleKind.NodeNext,
        moduleResolution: ts.ModuleResolutionKind.NodeNext,
        target: ts.ScriptTarget.ES2022,
        noEmit: true,
        skipLibCheck: true,
      });
      const checker = program.getTypeChecker();
      const sourceFile = program.getSourceFile(file);
      expect(sourceFile).toBeDefined();
      const symbol = checker.getSymbolAtLocation(sourceFile!);
      expect(symbol).toBeDefined();
      const exports = checker.getExportsOfModule(symbol!);
      expect(exports.map((item) => item.name)).toEqual(
        expect.arrayContaining([
          ...Object.keys(esm),
          'HtmlString',
          'HeadingProps',
          'Layouts',
          'Tag',
        ]),
      );
      const values = exports
        .filter((item) => {
          const resolved =
            item.flags & ts.SymbolFlags.Alias
              ? checker.getAliasedSymbol(item)
              : item;
          return Boolean(resolved.flags & ts.SymbolFlags.Value);
        })
        .map((item) => item.name)
        .sort();
      expect(values).toEqual(Object.keys(esm).sort());
    },
  );

  test('published declarations let a strict TypeScript consumer use the public API', () => {
    const file = path.join(consumer, 'consumer.ts');
    fs.writeFileSync(
      file,
      [
        'import components, { text, renderTag, Pipeline } from ' +
          JSON.stringify(manifest.name) +
          ';',
        'import type { HtmlString, HeadingProps, Tag, TextAtomProps } from ' +
          JSON.stringify(manifest.name) +
          ';',
        "const heading: HeadingProps = { content: 'Heading' };",
        "const atom: TextAtomProps = { content: 'Text' };",
        "const tag: Tag = { kind: 'footer', text: 'Footer' };",
        'export const html: HtmlString[] = [components.headingComponent(heading), text(atom), renderTag(tag)];',
        'export const pipeline = new Pipeline([]).run(html.join(""));',
        '// @ts-expect-error heading content must be a string',
        'components.headingComponent({ content: 42 });',
        '',
      ].join('\n'),
    );
    const program = ts.createProgram([file], {
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      target: ts.ScriptTarget.ES2022,
      strict: true,
      // @llazyemail/component-types publishes its declarations as TypeScript source.
      allowImportingTsExtensions: true,
      noEmit: true,
      skipLibCheck: true,
      types: [],
    });
    const diagnostics = ts.getPreEmitDiagnostics(program);
    expect(
      diagnostics.map((item) =>
        ts.flattenDiagnosticMessageText(item.messageText, '\n'),
      ),
    ).toEqual([]);
    const resolved = ts.resolveModuleName(
      manifest.name,
      file,
      {
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
      },
      ts.sys,
    ).resolvedModule;
    expect(fs.realpathSync(resolved!.resolvedFileName)).toBe(
      fs.realpathSync(path.join(installed, normalize(manifest.types))),
    );
  });
});

describe('structural rendering invariants', () => {
  test.each(componentNames)('%s renders balanced HTML', (name) => {
    const html = renderComponent(api, name);
    const elements = expectValidHtml(html);
    expect(
      elements
        .filter((element) => element.depth === 0)
        .map((element) => element.tag),
    ).toEqual([componentRoots[name]]);
    if (
      ![
        'imageComponent',
        'imageLinkedComponent',
        'mainTitleImageComponent',
        'separatorComponent',
      ].includes(name)
    ) {
      expect(html).toContain(props.content);
    }
    expect(renderComponent(api, name)).toBe(html);
  });

  test.each(atomNames)(
    '%s atom renders balanced HTML with default and explicit inputs',
    (name) => {
      expectValidHtml(renderAtom(api, name));
      const defaults = {
        text: () => api.text(),
        link: () => api.link(),
        image: () => api.image(),
        spacer: () => api.spacer(),
        divider: () => api.divider(),
      };
      expectValidHtml(defaults[name]());
    },
  );

  test('preserves nested list and paragraph content', () => {
    const components = api.default;
    const list = components.listComponent({
      content: [
        components.listItemComponent({ content: 'First' }),
        components.listItemComponent({ content: 'Second' }),
      ].join(''),
    });
    const elements = expectValidHtml(list);
    expect(
      elements
        .filter((element) => element.tag === 'li')
        .map((element) => element.parent),
    ).toEqual(['ul', 'ul']);
    expect(list.indexOf('First')).toBeLessThan(list.indexOf('Second'));

    const paragraph = components.paragraphComponent({
      content: components.strongComponent({
        content: components.italicComponent({ content: 'Привіт, світе 🌍' }),
      }),
    });
    const nested = expectValidHtml(paragraph);
    expect(nested.find((element) => element.tag === 'i')?.parent).toBe(
      'strong',
    );
    expect(paragraph).toContain('Привіт, світе 🌍');
  });

  test('renders images and linked images with the supplied metadata', () => {
    const components = api.default;
    for (const html of [
      components.imageComponent(props),
      components.mainTitleImageComponent(props),
      components.imageLinkedComponent(props),
    ]) {
      const elements = expectValidHtml(html);
      expect(elements.filter((element) => element.tag === 'img')).toHaveLength(
        1,
      );
      expect(html).toContain('src="' + props.src + '"');
      expect(html).toContain('alt="' + props.altText + '"');
    }
    const linked = expectValidHtml(components.imageLinkedComponent(props));
    expect(linked.find((element) => element.tag === 'img')?.parent).toBe('a');
    expectValidHtml(components.separatorComponent());
  });

  test.each(tags.map((tag, index) => [index, tag.kind, tag] as const))(
    'tag %i (%s) renders balanced HTML',
    (_index, _kind, tag) => {
      const copy = structuredClone(tag);
      const html = api.renderTag(copy);
      expectValidHtml(html);
      expect(copy).toEqual(tag);
    },
  );

  test('email renderer joins blocks in order and returns an empty string for no blocks', () => {
    const renderer = new api.EmailRenderer();
    const html = renderer.renderAll(tags);
    const elements = expectValidHtml(html);
    expect(
      elements
        .filter((element) => element.depth === 0)
        .map((element) => element.tag),
    ).toEqual(['h1', 'div', 'table', 'section', 'section', 'footer']);
    expect(
      elements
        .filter((element) => element.tag === 'td')
        .map((element) => element.parent),
    ).toEqual(['tr', 'tr']);
    expect(renderer.renderAll([])).toBe('');
  });
});
