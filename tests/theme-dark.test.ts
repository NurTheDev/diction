/** #36 · dark mode guard: no flash, prints on white, photos re-inverted, toggle in both headers, both languages. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import bn from '../src/messages/bn.json';
import en from '../src/messages/en.json';

const read=(f:string)=>readFileSync(f,'utf8');
const css=read('src/styles/theme-dark.css');
const layout=read('src/app/[locale]/layout.tsx');
const toggle=read('src/components/theme/theme-toggle.tsx');

assert.ok(/html\[data-theme="dark"\]\s*\{[^}]*filter:\s*invert\(1\) hue-rotate\(180deg\)/.test(css),'the page is inverted with hues turned back');
assert.ok(/:is\(img, video, iframe, canvas, picture/.test(css),'photos, video and embeds are inverted back');
assert.ok(/html\[data-theme="dark"\] dialog:modal\s*\{[^}]*filter:\s*invert\(1\) hue-rotate\(180deg\)/.test(css),
  'top-layer edit drawers and modal forms paint dark, not only the page beneath them');
assert.ok(/@media print\s*\{[\s\S]*filter:\s*none/.test(css),'receipts print on white');
assert.ok(layout.includes('localStorage.getItem("theme")==="dark"')&&toggle.includes('THEME_KEY = "theme"'),'boot script and toggle share one storage key');
assert.ok(layout.includes('suppressHydrationWarning'),'the pre-paint attribute does not trip hydration');
assert.ok(read('src/components/layout/header.tsx').includes('<ThemeToggle'),'public header (and portals) can switch');
assert.ok(read('src/components/admin/top-header.tsx').includes('<ThemeToggle'),'admin header can switch');
for(const m of [bn,en] as Record<string,Record<string,unknown>>[]){
  for(const ns of ['nav','adminRedesign'])assert.ok(m[ns].themeDark&&m[ns].themeLight,`${ns}.themeDark/themeLight in both languages`);
}
console.log('theme-dark: ok');
