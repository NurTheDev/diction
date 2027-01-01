/**
 * UX-B · Stylesheet architecture guard.
 *
 * `src/app/globals.css` used to be a 44,031-line append-only file. It is now an ordered `@import`
 * manifest over `src/styles/**`. Because later layers intentionally override earlier ones, two things
 * must always hold:
 *   1. The manifest stays a manifest (no new rules pasted back into it), and every local `@import`
 *      resolves to a real, balanced partial imported at most once.
 *   2. Asset URLs stay root-absolute (`/fonts/...`), and cascade-critical anchors (Tailwind theme
 *      tokens, reduced-motion guard, admin shell, spinner/toast, loading skeleton) still resolve in
 *      order across the bundle.
 *
 * Run: npx tsx tests/css-architecture.test.ts (wired into `test:unit:core`)
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';

const ENTRY = 'src/app/globals.css';
const manifest = readFileSync(ENTRY, 'utf8');
const lines = manifest.trim().split('\n');
assert.ok(lines.length < 120, `globals.css must stay a thin manifest (found ${lines.length} lines)`);
assert.equal(lines[0], '@import "tailwindcss";', 'Tailwind v4 is imported first');

const IMPORT = /@import\s+["']([^"']+)["'];/g;
const seen = new Set<string>();
const ordered: string[] = [];

function collect(file: string): void {
  if (seen.has(file)) return;
  seen.add(file);
  const text = readFileSync(file, 'utf8');
  /* Strip comments before checking that non-entry files hold rules, not stray @imports after rules. */
  const withoutComments = text.replace(/\/\*[\s\S]*?\*\//g, '');
  let balance = 0;
  for (const ch of withoutComments) {
    if (ch === '{') balance += 1;
    else if (ch === '}') balance -= 1;
    assert.ok(balance >= 0, `${file} closes a brace it never opened`);
  }
  assert.equal(balance, 0, `${file} has balanced braces`);
  for (const match of text.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) {
    const url = match[1];
    if (url.startsWith('data:') || url.startsWith('http')) continue;
    assert.ok(url.startsWith('/'), `${file} uses a relative asset url "${url}" that would break under src/styles/`);
  }
  for (const match of text.matchAll(IMPORT)) {
    const spec = match[1];
    if (!spec.startsWith('.')) continue;
    const target = normalize(join(dirname(file), spec));
    assert.ok(existsSync(target), `${file} imports missing partial ${spec} (${target})`);
    collect(target);
  }
  ordered.push(file);
}

collect(ENTRY);
assert.ok(ordered.length >= 35, `expected the domain partials to be wired in (found ${ordered.length - 1})`);

/* A partial nobody imports is dead CSS that looks live (roadmap #39 shipped one by mistake): every file
   under src/styles must be reached from the manifest. */
const allPartials = (function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : name.endsWith('.css') ? [normalize(path)] : [];
  });
})('src/styles');
assert.deepEqual(allPartials.filter((file) => !seen.has(file)), [], 'every stylesheet under src/styles is imported from globals.css');

/* Every local import in the manifest appears once — importing a partial twice would double overrides. */
const manifestImports = [...manifest.matchAll(IMPORT)].map((m) => normalize(join('src/app', m[1])));
assert.equal(
  new Set(manifestImports).size,
  manifestImports.length,
  'no partial is imported twice from globals.css',
);

const bundle = ordered.map((file) => readFileSync(file, 'utf8')).join('\n');
const compact = bundle.replace(/\s+/g, '');
for (const anchor of [
  '--color-primary:',
  '@media(prefers-reduced-motion:reduce){*,*:before,*:after{scroll-behavior:auto!important;transition:none!important;animation:none!important',
  '.admin-shell{',
  '@keyframesadmin-spin',
  '.admin-toast{',
  '@keyframesldg-shimmer',
  '.dops-card{',
  '.cred-card{',
]) {
  assert.ok(compact.includes(anchor), `bundle lost cascade anchor: ${anchor}`);
}
assert.ok(
  compact.indexOf('.admin-shell{') < compact.lastIndexOf('.dops-card{'),
  'admin foundations still precede later dashboard layers',
);

/* Components must not side-import their own .css files: Turbopack orders component CSS by import
   discovery, which silently re-introduces cascade races against the manifest. The site layout loads public.css;
   admin and the portals load globals.css after it, which repeats every rule in the one true order. */
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}
const sideImports = walk('src')
  .filter((f) => /\.(tsx?|jsx?)$/.test(f))
  .flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/import\s+['"]([^'"]+\.css)['"]/g)].map((m) => `${f} ${m[1]}`))
  .filter((entry) => entry !== 'src/app/[locale]/layout.tsx ../public.css' && !/^src\/app\/\[locale\]\/[\w/-]+\/(layout|page)\.tsx @\/app\/globals\.css$/.test(entry));
assert.deepEqual(sideImports, [], 'the site layout imports public.css, a whole section imports globals.css, and nothing else imports CSS');

console.log(
  `CSS architecture: globals.css is a ${lines.length}-line manifest over ${ordered.length - 1} balanced domain partials, ` +
    'each imported once, no component CSS imports, root-absolute asset URLs intact, cascade anchors in order.',
);
