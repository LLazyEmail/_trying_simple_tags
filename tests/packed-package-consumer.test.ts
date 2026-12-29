import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';
import ts from 'typescript';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

interface Manifest {
  name: string;
  version: string;
  type: string;
  main: string;
  module: string;
  browser: string;
  types: string;
  exports: Record<string, Record<string, string>>;
  dependencies: Record<string, string>;
  sideEffects: boolean;
}

interface PackedPackage {
  filename: string;
  name: string;
  version: string;
  files: Array<{ path: string }>;
}

const sourceManifest = JSON.parse(
  fs.readFileSync(path.join(root, 'package.json'), 'utf8'),
) as Manifest;
const packageName = sourceManifest.name;
const normalize = (file: string) => file.replace(/^\.\//, '');
const literal = (value: unknown) => JSON.stringify(value);

describe('packed npm package consumer', () => {
  let temp: string;
  let consumer: string;
  let installed: string;
  let manifest: Manifest;
  let packed: PackedPackage;
  let archiveFiles: string[];

  function node(code: string, args: string[] = [], ext = '.mjs') {
    const result = spawnSync(
      process.execPath,
      [...args, '--input-type=' + (ext === '.cjs' ? 'commonjs' : 'module')],
      {
        cwd: consumer,
        input: code,
        encoding: 'utf8',
        timeout: 30000,
      },
    );
    if (result.error) throw result.error;
    if (result.status !== 0) {
      throw new Error(
        'Consumer process failed:\n' + result.stdout + '\n' + result.stderr,
      );
    }
    return JSON.parse(result.stdout);
  }

  beforeAll(() => {
    temp = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), 'simple-tags-packed-')),
    );
    const staged = path.join(temp, 'source');
    consumer = path.join(temp, 'consumer');
    fs.mkdirSync(staged);
    fs.mkdirSync(consumer);

    // The main CI workflow runs tests before building. Build an isolated copy
    // so this suite neither depends on nor changes the repository's dist/.
    const excluded = new Set([
      '.git',
      'node_modules',
      'dist',
      'coverage',
      '.npmrc',
    ]);
    for (const entry of fs.readdirSync(root)) {
      if (excluded.has(entry)) continue;
      fs.cpSync(path.join(root, entry), path.join(staged, entry), {
        recursive: true,
        dereference: false,
        filter: (file) => !file.endsWith('.log'),
      });
    }
    fs.symlinkSync(
      path.join(root, 'node_modules'),
      path.join(staged, 'node_modules'),
      'dir',
    );
    execFileSync(
      process.execPath,
      [
        fs.realpathSync(path.join(root, 'node_modules', '.bin', 'tsup')),
        '--silent',
      ],
      { cwd: staged, stdio: 'pipe', timeout: 90000 },
    );

    const output = execFileSync(
      'npm',
      [
        'pack',
        '--json',
        '--ignore-scripts',
        '--offline',
        '--pack-destination',
        temp,
      ],
      {
        cwd: staged,
        encoding: 'utf8',
        timeout: 60000,
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    const parsed = JSON.parse(output);
    packed = (
      Array.isArray(parsed) ? parsed[0] : Object.values(parsed)[0]
    ) as PackedPackage;
    const tarball = path.join(temp, packed.filename);
    expect(fs.existsSync(tarball)).toBe(true);

    installed = path.join(consumer, 'node_modules', ...packageName.split('/'));
    fs.mkdirSync(installed, { recursive: true });
    archiveFiles = execFileSync('tar', ['-tzf', tarball], { encoding: 'utf8' })
      .trim()
      .split('\n')
      .filter((file) => !file.endsWith('/'));
    execFileSync('tar', [
      '-xzf',
      tarball,
      '--strip-components=1',
      '-C',
      installed,
    ]);
    manifest = JSON.parse(
      fs.readFileSync(path.join(installed, 'package.json'), 'utf8'),
    ) as Manifest;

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
      literal({ name: 'simple-tags-consumer', private: true, type: 'module' }),
    );
  }, 120000);

  afterAll(() => {
    if (temp) fs.rmSync(temp, { recursive: true, force: true });
  });

  test('actual tarball contains only the distribution and package metadata', () => {
    expect(archiveFiles.every((file) => file.startsWith('package/'))).toBe(
      true,
    );
    const files = archiveFiles.map((file) => file.slice('package/'.length));
    expect(files.sort()).toEqual(packed.files.map((file) => file.path).sort());
    expect(files).toEqual(
      expect.arrayContaining(['package.json', 'README.md', 'LICENSE']),
    );
    expect(
      files.filter(
        (file) =>
          !['package.json', 'README.md', 'LICENSE'].includes(file) &&
          !file.startsWith('dist/'),
      ),
    ).toEqual([]);
    expect(manifest.name).toBe(packageName);
    expect(manifest.version).toBe(sourceManifest.version);
    expect(manifest.exports).toEqual(sourceManifest.exports);
    expect(manifest.dependencies).toEqual(sourceManifest.dependencies);
    expect(manifest.sideEffects).toBe(false);
  });

  test('every advertised entry point resolves to a file in the tarball', () => {
    const conditions = manifest.exports['.'];
    expect(Object.keys(manifest.exports)).toEqual(['.']);
    expect(conditions).toEqual({
      types: './' + normalize(manifest.types),
      browser: './' + normalize(manifest.browser),
      import: './' + normalize(manifest.module),
      require: './' + normalize(manifest.main),
      default: './' + normalize(manifest.module),
    });
    expect(Object.keys(conditions)[0]).toBe('types');
    expect(Object.keys(conditions).at(-1)).toBe('default');
    const files = packed.files.map((file) => file.path);
    for (const target of Object.values(conditions)) {
      expect(files).toContain(normalize(target));
      expect(
        fs.statSync(path.join(installed, normalize(target))).size,
      ).toBeGreaterThan(0);
    }
  });

  test('ESM consumer imports the public entry point and renders HTML', () => {
    const result = node(`
      import components, * as api from ${literal(packageName)};
      console.log(JSON.stringify({
        resolved: import.meta.resolve(${literal(packageName)}),
        sameDefault: components === api.default,
        names: Object.keys(api).sort(),
        strong: components.strongComponent({ content: 'packed' }),
        text: api.text({ content: 'consumer' }),
        pipeline: new api.Pipeline([]).run('unchanged'),
      }));
    `);
    expect(result.resolved).toBe(
      pathToFileURL(path.join(installed, normalize(manifest.module))).toString(),
    );
    expect(result.sameDefault).toBe(true);
    expect(result.strong).toBe(
      '<strong style="font-weight: bolder;">packed</strong>',
    );
    expect(result.text).toContain('consumer');
    expect(result.pipeline).toBe('unchanged');
    expect(result.names).toEqual(
      expect.arrayContaining(['default', 'atoms', 'Pipeline', 'renderTag']),
    );
  });

  test('CommonJS condition resolves and its bundle provides the same API', () => {
    // Direct Node require() currently fails because this .js file is inside an
    // ES module package. Evaluate the bundle as bundlers do instead.
    const result = node(
      `
      const fs = require('node:fs');
      const { createRequire } = require('node:module');
      const path = require('node:path');
      const resolved = require.resolve(${literal(packageName)});
      const loaded = { exports: {} };
      const wrapper = new Function(
        'exports', 'require', 'module', '__filename', '__dirname',
        fs.readFileSync(resolved, 'utf8'),
      );
      wrapper(loaded.exports, createRequire(resolved), loaded, resolved, path.dirname(resolved));
      const api = loaded.exports;
      console.log(JSON.stringify({
        resolved,
        names: Object.keys(api).filter(name => name !== '__esModule').sort(),
        esModule: api.__esModule,
        strong: api.default.strongComponent({ content: 'packed' }),
        pipeline: new api.Pipeline([]).run('unchanged'),
      }));
    `,
      [],
      '.cjs',
    );
    const esmNames = node(`
      import * as api from ${literal(packageName)};
      console.log(JSON.stringify(Object.keys(api).sort()));
    `);
    expect(result.resolved).toBe(
      path.join(installed, normalize(manifest.main)),
    );
    expect(result.esModule).toBe(true);
    expect(result.names).toEqual(esmNames);
    expect(result.strong).toBe(
      '<strong style="font-weight: bolder;">packed</strong>',
    );
    expect(result.pipeline).toBe('unchanged');
  });

  test.each(['module', 'commonjs'])(
    'browser condition selects a self-contained bundle for %s consumers',
    (kind) => {
      const resolved =
        kind === 'module'
          ? node(
              `console.log(JSON.stringify(import.meta.resolve(${literal(packageName)})));`,
              ['--conditions=browser'],
            )
          : node(
              `console.log(JSON.stringify(require.resolve(${literal(packageName)})));`,
              ['--conditions=browser'],
              '.cjs',
            );
      const file = path.join(installed, normalize(manifest.browser));
      expect(resolved).toBe(
        kind === 'module' ? pathToFileURL(file).toString() : file,
      );

      const context = vm.createContext({});
      vm.runInContext(fs.readFileSync(file, 'utf8'), context);
      const api = context.newsletterLayoutsTypographyPlainJS;
      expect(api.default.strongComponent({ content: 'packed' })).toBe(
        '<strong style="font-weight: bolder;">packed</strong>',
      );
      expect(api.text({ content: 'browser' })).toContain('browser');
    },
  );

  test('packaged source maps match the installed bundles', () => {
    for (const bundle of [manifest.main, manifest.module, manifest.browser]) {
      const file = path.join(installed, normalize(bundle));
      const content = fs.readFileSync(file, 'utf8');
      const reference = content.match(/\/\/# sourceMappingURL=(.+)$/m)?.[1];
      expect(reference).toBe(path.basename(file) + '.map');
      const map = JSON.parse(
        fs.readFileSync(path.join(path.dirname(file), reference!), 'utf8'),
      );
      expect(map.version).toBe(3);
      expect(map.mappings.length).toBeGreaterThan(0);
      expect(map.sources.length).toBeGreaterThan(0);
      expect(map.sourcesContent).toHaveLength(map.sources.length);
      expect(map.sources).toContain('../src/index.ts');
      for (const [index, source] of (map.sources as string[]).entries()) {
        expect(path.isAbsolute(source)).toBe(false);
        expect(typeof map.sourcesContent[index]).toBe('string');
      }
    }
  });

  test.each([
    {
      name: 'bundler',
      module: ts.ModuleKind.ESNext,
      resolution: ts.ModuleResolutionKind.Bundler,
      ext: '.ts',
    },
    {
      name: 'NodeNext ESM',
      module: ts.ModuleKind.NodeNext,
      resolution: ts.ModuleResolutionKind.NodeNext,
      ext: '.mts',
    },
    {
      name: 'NodeNext CommonJS',
      module: ts.ModuleKind.NodeNext,
      resolution: ts.ModuleResolutionKind.NodeNext,
      ext: '.cts',
    },
  ])(
    'TypeScript consumer uses the published declarations with $name resolution',
    ({ module, resolution, ext }) => {
      const file = path.join(consumer, 'consumer' + ext);
      const spec = literal(packageName);
      const imports =
        ext === '.cts'
          ? [
              `import api = require(${spec});`,
              'const components = api.default;',
            ]
          : [`import components, * as api from ${spec};`];
      fs.writeFileSync(
        file,
        [
          ...imports,
          'type HeadingProps = import(' + spec + ').HeadingProps;',
          'type TextAtomProps = import(' + spec + ').TextAtomProps;',
          "const heading: HeadingProps = { content: 'Heading' };",
          "const atom: TextAtomProps = { content: 'Text' };",
          'export const html: string[] = [components.headingComponent(heading), api.text(atom)];',
          'export const rendered = new api.Pipeline([]).run(html.join(""));',
          '// @ts-expect-error heading content must be a string',
          'components.headingComponent({ content: 42 });',
          '// @ts-expect-error unknown public export',
          'api.doesNotExist();',
          ...[
            'package.json',
            'dist/index.es.js',
            'dist/index.d.ts',
            'src/index.ts',
          ].flatMap((subpath) => [
            '// @ts-expect-error internal subpaths are not exported',
            `import type { Pipeline as Hidden${subpath.replace(/[^a-zA-Z]/g, '')} } from ${literal(packageName + '/' + subpath)};`,
          ]),
          '',
        ].join('\n'),
      );
      const options: ts.CompilerOptions = {
        module,
        moduleResolution: resolution,
        target: ts.ScriptTarget.ES2022,
        strict: true,
        noUnusedLocals: false,
        esModuleInterop: true,
        // The shared component types are published as TypeScript source.
        allowImportingTsExtensions: true,
        noEmit: true,
        skipLibCheck: true,
        types: [],
      };
      const program = ts.createProgram([file], options);
      const diagnostics = ts.getPreEmitDiagnostics(program);
      expect(
        diagnostics.map((item) =>
          ts.flattenDiagnosticMessageText(item.messageText, '\n'),
        ),
      ).toEqual([]);

      const mode =
        ext === '.cts' ? ts.ModuleKind.CommonJS : ts.ModuleKind.ESNext;
      const resolved = ts.resolveModuleName(
        packageName,
        file,
        options,
        ts.sys,
        undefined,
        undefined,
        mode,
      ).resolvedModule;
      expect(resolved).toBeDefined();
      expect(fs.realpathSync(resolved!.resolvedFileName)).toBe(
        path.join(installed, normalize(manifest.types)),
      );
    },
  );

  test.each(['dist/index.d.ts', 'dist/index.d.cts'])(
    '%s declares runtime exports matching the ESM entry point',
    (declaration) => {
      const file = path.join(installed, declaration);
      expect(fs.existsSync(file)).toBe(true);
      const program = ts.createProgram([file], {
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        target: ts.ScriptTarget.ES2022,
        allowImportingTsExtensions: true,
        noEmit: true,
        skipLibCheck: true,
        types: [],
      });
      const checker = program.getTypeChecker();
      const symbol = checker.getSymbolAtLocation(program.getSourceFile(file)!);
      expect(symbol).toBeDefined();
      const exported = checker.getExportsOfModule(symbol!);
      const values = exported
        .filter((item) => {
          const target =
            item.flags & ts.SymbolFlags.Alias
              ? checker.getAliasedSymbol(item)
              : item;
          return Boolean(target.flags & ts.SymbolFlags.Value);
        })
        .map((item) => item.name)
        .sort();
      const runtime = node(`
        import * as api from ${literal(packageName)};
        console.log(JSON.stringify(Object.keys(api).sort()));
      `);
      expect(values).toEqual(runtime);
      expect(exported.map((item) => item.name)).toEqual(
        expect.arrayContaining([
          'HtmlString',
          'HeadingProps',
          'Tag',
          'Layouts',
        ]),
      );
    },
  );

  test.each([
    'package.json',
    'README.md',
    'dist',
    'dist/index.es.js',
    'dist/index.cjs.js',
    'dist/index.iife.js',
    'dist/index.d.ts',
    'src/index.ts',
    'types/index.ts',
    'tests/index.exports.test.ts',
  ])('blocks ESM and CommonJS access to the internal path %s', (subpath) => {
    const spec = literal(packageName + '/' + subpath);
    const result = node(`
      import { createRequire } from 'node:module';
      const require = createRequire(process.cwd() + '/consumer.cjs');
      const spec = ${spec};
      const capture = async (load) => {
        try {
          await load();
          return 'loaded';
        } catch (error) {
          return error.code;
        }
      };
      console.log(JSON.stringify({
        resolveEsm: await capture(() => import.meta.resolve(spec)),
        importEsm: await capture(() => import(spec)),
        resolveCjs: await capture(() => require.resolve(spec)),
        requireCjs: await capture(() => require(spec)),
      }));
    `);
    expect(result).toEqual({
      resolveEsm: 'ERR_PACKAGE_PATH_NOT_EXPORTED',
      importEsm: 'ERR_PACKAGE_PATH_NOT_EXPORTED',
      resolveCjs: 'ERR_PACKAGE_PATH_NOT_EXPORTED',
      requireCjs: 'ERR_PACKAGE_PATH_NOT_EXPORTED',
    });
  });

  test.each(['../package.json', 'dist/../index.es.js'])(
    'rejects traversal through the public package name: %s',
    (subpath) => {
      const result = node(`
        import { createRequire } from 'node:module';
        const require = createRequire(process.cwd() + '/consumer.cjs');
        const spec = ${literal(packageName + '/' + subpath)};
        const codes = [];
        try { import.meta.resolve(spec); codes.push('resolved'); }
        catch (error) { codes.push(error.code); }
        try { require.resolve(spec); codes.push('resolved'); }
        catch (error) { codes.push(error.code); }
        console.log(JSON.stringify(codes));
      `);
      expect(result).toEqual([
        'ERR_PACKAGE_PATH_NOT_EXPORTED',
        'ERR_PACKAGE_PATH_NOT_EXPORTED',
      ]);
    },
  );
});
