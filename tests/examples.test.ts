import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const examplesDir = path.join(repoRoot, 'examples');

/** Expected stdout (trimmed) for every runnable example. */
const expected: Record<string, string> = {
  '01-basic-tags.mjs': [
    'paragraph: <div dir="ltr" style="text-align: justify;">',
    '    <span style="font-size:16px"><span style="font-family:trebuchet ms,lucida grande,lucida sans unicode,lucida sans,tahoma,sans-serif">',
    '    Hello',
    '    </span></span></div>',
    'link: <a href="https://example.com" target="_blank" style="mso-line-height-rule: exactly;-ms-text-size-adjust: 100%;-webkit-text-size-adjust: 100%;color: #111111;font-weight: bold;text-decoration: underline;">Read</a>',
    'header: <h1 style="text-align:center">Weekly digest</h1>',
    'content: <div style="width:600px"><p>Body copy</p></div>',
    'footer: <footer>You subscribed</footer>',
  ].join('\n'),
  '02-hero-two-column.mjs': [
    '<section style="text-align:center"><img src="https://example.com/hero.png" alt="Spring flowers" /><h1>Spring sale</h1><p>Up to 30% off</p></section>',
    '<table class="columns" style="width:100%;border-collapse:collapse"><tr><td style="width:50%;vertical-align:top;padding-right:12px"><div dir="ltr" style="text-align: justify;">',
    '    <span style="font-size:16px"><span style="font-family:trebuchet ms,lucida grande,lucida sans unicode,lucida sans,tahoma,sans-serif">',
    '    Left column',
    '    </span></span></div></td><td style="width:50%;vertical-align:top;padding-left:12px"><div dir="ltr" style="text-align: justify;">',
    '    <span style="font-size:16px"><span style="font-family:trebuchet ms,lucida grande,lucida sans unicode,lucida sans,tahoma,sans-serif">',
    '    Right column',
    '    </span></span></div></td></tr></table>',
  ].join('\n'),
  '03-styles-and-escaping.mjs': [
    'styled header: <h1 id="promo" class="title" style="color:#ff6600;font-size:24px">Tips &amp; tricks</h1>',
    'escaped hero: <section><img src="https://example.com/a.png?x=1&amp;y=2" alt="&quot;quoted&quot; alt" /><h1>&lt;script&gt;alert(1)&lt;/script&gt;</h1></section>',
    'atom text: <span class="muted" style="color:#666666">Small print</span>',
    'atom spacer: <div style="display:block;height:16px;line-height:16px;font-size:16px;">&nbsp;</div>',
  ].join('\n'),
  '04-render-all-email.mjs': [
    '<body>',
    '<h1 style="text-align:left">Hello, Ada</h1>',
    '<section>',
    '<h1>Your June recap</h1>',
    '<p>Three stories worth reading</p>',
    '</section>',
    '<table style="width:100%;border-collapse:collapse">',
    '<tr>',
    '<td style="width:50%;vertical-align:top;padding-right:8px">',
    '<div>',
    '<p>Story one</p>',
    '</div>',
    '</td>',
    '<td style="width:50%;vertical-align:top;padding-left:8px">',
    '<div>',
    '<p>Story two</p>',
    '</div>',
    '</td>',
    '</tr>',
    '</table>',
    '<div style="width:600px">',
    '<p>See you next month.</p>',
    '</div>',
    '<footer>Unsubscribe any time</footer>',
    '</body>',
    'error: true header - [header] text is required',
  ].join('\n'),
};

const exampleFiles = readdirSync(examplesDir)
  .filter((name) => name.endsWith('.mjs'))
  .sort();

function runExample(name: string): string {
  return execFileSync(process.execPath, [path.join('examples', name)], {
    cwd: repoRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

describe('examples', () => {
  beforeAll(() => {
    // Examples import the built ESM bundle from ../dist/index.es.js.
    if (!existsSync(path.join(repoRoot, 'dist', 'index.es.js'))) {
      execFileSync('npm', ['run', 'build'], { cwd: repoRoot, stdio: 'ignore' });
    }
  }, 60_000);

  it('ships the documented examples and documents each one', () => {
    expect(exampleFiles).toEqual(Object.keys(expected).sort());
    const readme = readFileSync(path.join(examplesDir, 'README.md'), 'utf8');
    for (const name of exampleFiles) {
      expect(readme).toContain(name);
    }
  });

  it.each(exampleFiles)('%s runs cleanly with the expected output', (name) => {
    expect(runExample(name)).toBe(expected[name]);
  });

  it('keeps examples/ out of the published package', () => {
    const pkg = JSON.parse(
      readFileSync(path.join(repoRoot, 'package.json'), 'utf8'),
    ) as { files?: string[] };
    expect(pkg.files).toEqual(['dist']);

    const packed = execFileSync('npm', ['pack', '--dry-run', '--json'], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const [{ files }] = JSON.parse(packed) as {
      files: { path: string }[];
    }[];
    expect(files.length).toBeGreaterThan(0);
    expect(files.filter(({ path: p }) => p.startsWith('examples/'))).toEqual(
      [],
    );
    expect(files.filter(({ path: p }) => p.startsWith('tests/'))).toEqual([]);
  }, 60_000);
});
