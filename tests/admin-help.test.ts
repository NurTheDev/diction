/** Every admin page has help steps of its own (or of the page above it), the same number in both languages, and no text for a page that is gone. */
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {navGroups} from '../src/components/admin/nav-items';
import bn from '../src/messages/bn.json';
import en from '../src/messages/en.json';

const [bangla,english]=[bn.adminHelp.pages,en.adminHelp.pages] as Record<string,string[]>[];
assert.deepEqual(Object.keys(bangla),Object.keys(english));
for(const [page,steps] of Object.entries(bangla)){
  assert(steps.length>=2&&steps.length<=3&&steps.length===english[page].length,page);
  assert(existsSync(`src/app/[locale]${page.split('?')[0]}/page.tsx`),`${page} is no page`);
}
const missing=navGroups.flatMap((group)=>group.items.map(([href])=>href.split('?')[0])).filter((href)=>!bangla[href]&&!bangla[href.slice(0,href.lastIndexOf('/'))]);
assert.deepEqual([...new Set(missing)],[],'every screen of the menu explains itself');
console.log(`Admin help: ${Object.keys(bangla).length} pages explained in two languages.`);
