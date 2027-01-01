/**
 * Every test file of one kind, several at a time: `npm run test:all -- unit`, `-- db` or `-- browser`.
 *
 *   unit     tests/*.test.ts: no database, no browser
 *   db       *.integration.ts that only needs the throwaway MongoDB it starts itself
 *   browser  *.integration.ts that also starts the built app and opens Chromium (`npm run build` first)
 *
 * Files are found by what they contain, so a new test joins by itself. Tests that attach to the app
 * `npm run test-mode` starts are not here: `npm run verify` runs those.
 * `--only=word` keeps the files with that word in their name; `--shard=1/4` runs one part of the list (GitHub).
 */
import {spawn} from 'node:child_process';
import {existsSync,mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {availableParallelism} from 'node:os';

const kind=process.argv[2],option=(name:string)=>process.argv.find(arg=>arg.startsWith(`--${name}=`))?.split('=')[1]||'';
/** These need an address that is already running, or build the whole site themselves. */
const APART=['ux.test.ts','integration.test.ts','portal-layout.integration.test.ts','atlas-check.integration.test.ts'];
const kindOf=(name:string)=>{
  if(name.endsWith('.test.ts'))return APART.includes(name)?'':'unit';
  if(!name.endsWith('.integration.ts'))return '';
  const text=readFileSync(`tests/${name}`,'utf8');
  if(!text.includes('playwright'))return 'db';
  return text.includes('TEST_ORIGIN')?'':'browser';
};
if(!['unit','db','browser'].includes(kind)){console.error('Say which: unit, db or browser.');process.exit(2)}
const [part,parts]=(option('shard')||'1/1').split('/').map(Number);
const files=readdirSync('tests').filter(name=>kindOf(name)===kind&&name.includes(option('only'))).sort().filter((_,index)=>index%parts===part-1);
const commands=readFileSync('package.json','utf8');
const logs='verify-output/tests';mkdirSync(logs,{recursive:true});

/** The app reads `.env.local` for every name that is not set. Set and empty, no test can reach the real database or a provider. */
const real=existsSync('.env.local')?[...readFileSync('.env.local','utf8').matchAll(/^([A-Z][A-Z0-9_]+)=/gm)].map(match=>match[1]):[];
const env:Record<string,string|undefined>={...process.env,...(kind==='browser'?Object.fromEntries(real.map(name=>[name,''])):{}),SMS_PROVIDER:'mock',...(kind==='unit'?{}:{CENTER_DATA_MODE:'test'})};

const run=(name:string)=>new Promise<boolean>(resolve=>{
  const from=Date.now(),chunks:Buffer[]=[];
  // Server code needs the react-server condition; a file package.json runs without it keeps running without it.
  const plain=commands.includes(`tsx tests/${name}`);
  const child=spawn('node_modules/.bin/tsx',[...(plain?[]:['--conditions=react-server']),`tests/${name}`],{env:env as NodeJS.ProcessEnv,detached:true});
  const timer=setTimeout(()=>{try{process.kill(-child.pid!,'SIGKILL')}catch{/* already gone */}},8*60_000);
  for(const stream of [child.stdout,child.stderr])stream.on('data',(chunk:Buffer)=>chunks.push(chunk));
  child.on('close',code=>{
    clearTimeout(timer);
    const text=Buffer.concat(chunks).toString();writeFileSync(`${logs}/${name}.log`,text);
    console.log(`${code===0?'PASS':'FAIL'} ${Math.round((Date.now()-from)/1000)}s ${name}`);
    if(code!==0)console.log(text.split('\n').filter(line=>line.trim()&&!/^\s+at /.test(line)).slice(-25).map(line=>`     ${line.slice(0,300)}`).join('\n'));
    resolve(code===0);
  });
});
void (async()=>{
  const queue=[...files],failed:string[]=[],cores=availableParallelism();
  const width=Number(option('jobs'))||(kind==='unit'?Math.max(2,cores-2):kind==='db'?Math.max(2,Math.floor(cores/3)):Math.max(1,Math.floor(cores/5)));
  await Promise.all(Array.from({length:width},async()=>{for(let name=queue.shift();name;name=queue.shift())if(!await run(name))failed.push(name)}));
  console.log(`\n${kind}: ${files.length-failed.length} of ${files.length} passed.${failed.length?` Failed: ${failed.sort().join(', ')}`:''}`);
  process.exit(failed.length?1:0);
})();
