/**
 * Every text the code asks for by name exists in both languages, and gets the values it needs.
 * A missing one is shown to people as a code word such as "routine.dispatch.examSubject".
 * Names built at run time (`t(\`status.${x}\`)`) cannot be read here; their own tests cover them.
 */
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {join} from 'node:path';

type Tree = {[key: string]: unknown};
const catalogs = {bn: JSON.parse(readFileSync('src/messages/bn.json', 'utf8')) as Tree, en: JSON.parse(readFileSync('src/messages/en.json', 'utf8')) as Tree};
const at = (tree: Tree, path: string) => path.split('.').reduce<unknown>((node, key) => node && typeof node === 'object' ? (node as Tree)[key] : undefined, tree);
const files = (dir: string): string[] => readdirSync(dir, {withFileTypes: true}).flatMap(entry => entry.isDirectory() ? files(join(dir, entry.name)) : /\.tsx?$/.test(entry.name) ? [join(dir, entry.name)] : []);

/** Rule layers name a text without a translator of their own: the group their screen reads them from.
 * The routine page adds `day` to every sentence itself, so those are only checked for being there. */
const LAYERS: [RegExp, string, RegExp][] = [
  [/^src\/lib\/routine\//, 'routine', /\bsay\(\s*'([\w.]+)'\s*([,)])/g],
  [/^src\/lib\/teachers\//, 'teacherCvs', /\brefuse\(\s*'[A-Z_]+'\s*,\s*'([\w.]+)'\s*([,)])/g],
  [/^src\/lib\/leads\//, 'leads', /\brefuse\(\s*'[A-Z_]+'\s*,\s*'([\w.]+)'\s*([,)])/g],
  // `messageKey:'…',messageParams:{…}` — the values may come later, so only the name is checked.
  [/^src\/(lib\/leads\/|actions\/leads\.ts)/, 'leads', /\bmessageKey:\s*'([\w.]+)'(,)/g],
];
/** `messageText` already holds the sentence, so this name is never looked up. */
const SPOKEN = new Set(['leads.recycleBin.blocked']);

const problems: string[] = [];
let checked = 0;
function check(file: string, groups: string[], key: string, hasValues: boolean) {
  if (groups.some(group => SPOKEN.has(`${group}.${key}`))) return;
  checked += 1;
  for (const [locale, tree] of Object.entries(catalogs)) {
    const found = groups.map(group => at(tree, group ? `${group}.${key}` : key)).filter(value => value !== undefined);
    if (!found.length) problems.push(`${file}: ${locale} has no "${groups.join(' | ')}.${key}"`);
    else if (!hasValues && found.every(value => typeof value === 'string' && /\{\w+/.test(value.replace(/'\{[^']*'/g, '')))) problems.push(`${file}: "${groups.join(' | ')}.${key}" needs values (${locale})`);
  }
}
for (const file of files('src')) {
  const source = readFileSync(file, 'utf8');
  const spaces = [...new Set([...source.matchAll(/(?:useTranslations|getTranslations)\(\s*(?:\{[^}]*namespace:\s*)?["']([\w.]+)["']/g)].map(found => found[1]))];
  // `const t = await getTranslations(…)`, and the same inside `const [t, common] = await Promise.all([…])`.
  const names = new Set([...source.matchAll(/(\w+)\s*=\s*(?:await\s+)?(?:useTranslations|getTranslations)\(/g)].map(found => found[1]));
  if (/Promise\.all\(\[[^;]*getTranslations\(/.test(source)) names.add('t');
  // One file may hold several translators under one name, so a name may come from any group the file opens.
  if (spaces.length && !/(?:useTranslations|getTranslations)\((?:\)|[a-z{])/.test(source.replace(/\{[^}]*namespace:\s*["']/g, '')))
    for (const name of names)
      for (const call of source.matchAll(new RegExp(`(?<![\\w.])${name}\\(\\s*["']([\\w.]+)["']\\s*([,)])`, 'g')))
        check(file, spaces, call[1], call[2] === ',');
  for (const [where, group, pattern] of LAYERS)
    if (where.test(file)) for (const call of source.matchAll(pattern)) check(file, [group], call[1], call[2] === ',' || group === 'routine');
}
assert.ok(checked > 1000, `only ${checked} names were read: the pattern no longer matches the code`);
assert.deepEqual(problems, []);
console.log(`message keys: ${checked} named texts exist in Bangla and English with the values they need`);
