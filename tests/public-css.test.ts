/**
 * Public pages load `public.css`, a shorter copy of the `globals.css` manifest: the partials no public page can
 * use are left out, so a visitor's phone does not download the admin's styles. Everything else (admin, the
 * three portals, sign-in security, the preview pages) still loads the whole `globals.css`, in its own order.
 *
 * This test reads the public pages' own files and every component they import, and fails when one of them uses a
 * class that only a left-out partial styles. The fix is one line: add that partial back to `public.css`, in the
 * same place as in `globals.css`.
 */
import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync,statSync} from 'node:fs';
import {dirname,join,normalize} from 'node:path';

const read=(file:string)=>readFileSync(file,'utf8');
const partials=(file:string)=>[...read(file).matchAll(/^@import "\.\.\/(styles\/[^"]+)";/gm)].map(match=>`src/${match[1]}`);
const all=partials('src/app/globals.css'),used=partials('src/app/public.css');
assert.deepEqual(used,all.filter(file=>used.includes(file)),'public.css keeps the order of globals.css and adds nothing of its own');
assert.equal(read('src/app/public.css').split('\n')[0],'@import "tailwindcss";');

const walk=(dir:string):string[]=>readdirSync(dir).flatMap(name=>{const path=join(dir,name);return statSync(path).isDirectory()?walk(path):[path]});
const pages=walk('src/app').filter(file=>file.endsWith('.tsx'));
const full=pages.filter(file=>read(file).includes("import '@/app/globals.css'")).map(dirname);
for(const section of ['admin','dashboard','teacher','parent','account/security'])
  assert.ok(full.includes(`src/app/[locale]/${section}`),`${section} loads the whole stylesheet`);

const resolve=(from:string,spec:string)=>{
  const base=spec.startsWith('@/')?`src/${spec.slice(2)}`:spec.startsWith('.')?normalize(join(dirname(from),spec)):'';
  return base?[base,`${base}.ts`,`${base}.tsx`,`${base}/index.ts`,`${base}/index.tsx`].find(path=>existsSync(path)&&statSync(path).isFile()):undefined;
};
const queue=pages.filter(file=>!full.some(dir=>file.startsWith(`${dir}/`))),seen=new Set<string>(),words=new Set<string>(),starts=new Set<string>();
while(queue.length){
  const file=queue.pop()!;
  if(seen.has(file)||!/\.tsx?$/.test(file))continue;
  seen.add(file);
  const text=read(file);
  for(const word of text.match(/[A-Za-z_][\w-]*/g)||[])words.add(word);
  for(const match of text.matchAll(/([A-Za-z_][\w-]*-)\$\{/g))starts.add(match[1]); // `card-${kind}`
  for(const match of text.replace(/import type [^;]*;/g,'').matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)){const next=resolve(file,match[1]);if(next)queue.push(next)}
}
assert.ok(seen.size>100&&seen.has('src/app/[locale]/page.tsx'),'the public pages were really read');
const known=(name:string)=>words.has(name)||[...starts].some(start=>name.startsWith(start));

/** Split at the commas that are not inside brackets. */
const parts=(selector:string)=>{let depth=0;return [...selector].reduce((list,char)=>{depth+=char==='('?1:char===')'?-1:0;if(char===','&&!depth)list.push('');else list[list.length-1]+=char;return list},[''])};
/** Every selector of a partial that could match something on a public page: all its names are used there. */
export const reaches=(file:string)=>{
  const text=read(file).replace(/\/\*[\s\S]*?\*\//g,''),found:string[]=[];
  for(const match of text.matchAll(/([^{};]+)\{/g)){
    const selector=match[1].trim();
    if(selector.startsWith('@')||/^(from|to|[\d.]+%)/.test(selector))continue;
    for(const one of parts(selector)){
      const plain=one.replace(/:not\([^)]*\)/g,''),names=[...plain.matchAll(/\.([A-Za-z_][\w-]*)|\[([\w-]+)/g)].map(name=>name[1]||name[2]);
      if(names.every(known))found.push(one.trim().replace(/\s+/g,' '));
    }
  }
  return found;
};
const left=all.filter(file=>!used.includes(file));
assert.ok(left.length>=15,'the admin-only partials are left out');
for(const file of left)assert.deepEqual(reaches(file),[],`${file} styles something a public page uses: add it to src/app/public.css`);
// A colour, motion or font name made in a left-out partial would be missing too.
const kept=used.map(read).join('\n'),gone=left.map(read).join('\n'),names=(text:string,pattern:RegExp)=>new Set([...text.matchAll(pattern)].map(match=>match[1]));
for(const name of names(gone,/@keyframes\s+([\w-]+)/g))
  if(!names(kept,/@keyframes\s+([\w-]+)/g).has(name))assert.ok(!new RegExp(`animation[^;}]*\\b${name}\\b`).test(kept),`@keyframes ${name} is only in a left-out partial`);
for(const name of names(gone,/(--[\w-]+)\s*:/g))
  if(!names(kept,/(--[\w-]+)\s*:/g).has(name))assert.ok(!new RegExp(`var\\(${name}\\s*\\)`).test(kept),`${name} is only set in a left-out partial`);
if(process.argv.includes('--list'))for(const file of all)console.log(reaches(file).length,used.includes(file)?'in ':'out',file,reaches(file).slice(0,3).join(' | '));
console.log(`public-css: public pages load ${used.length} of ${all.length} partials (${Math.round(Buffer.byteLength(kept)/1024)} of ${Math.round(Buffer.byteLength(kept+gone)/1024)} KB); passed`);
