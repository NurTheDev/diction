/**
 * Every test file of one kind: `npm run test:all -- unit`, `-- db`, `-- browser` or `-- attached`.
 *
 *   unit     tests/*.test.ts: no database, no browser
 *   db       *.integration.ts that only needs the throwaway MongoDB it starts itself
 *   browser  *.integration.ts that also starts the built app and opens Chromium (`npm run build` first)
 *   attached *.integration.ts that reads TEST_ORIGIN: each gets its own `test-mode` app and database, because
 *            one test's sign-ins and students must not decide the next one's answer
 *
 * Files are found by what they contain, so a new test joins by itself. `--only=word,word` keeps the files with one
 * of the words in their name; `--shard=1/4` runs one part of the list; `--jobs=2` sets how many run side by side.
 */
import {spawn} from 'node:child_process';
import {existsSync,mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {availableParallelism} from 'node:os';

const kind=process.argv[2],option=(name:string)=>process.argv.find(arg=>arg.startsWith(`--${name}=`))?.split('=')[1]||'';
/** These need an address that is already running, or build the whole site themselves. */
const APART=['ux.test.ts','integration.test.ts','portal-layout.integration.test.ts','atlas-check.integration.test.ts',
  'dashboard-pages-polish.integration.ts','exam-only-admission-dev.integration.ts'];
/** They look for screens that were redesigned after they were written: docs/STALE-TESTS.md says what covers each now. `--old` runs them. */
const OLD=['batch-teachers','center-demo-e2e','center-dues-legacy-browser','center-fee-grid','center-import-e2e','center-m2-browser','center-students',
  'content-sheets','dashboard-modules','roles-editorial','workbook-import-browser'].map(name=>`${name}.integration.ts`);
const kindOf=(name:string)=>{
  if(APART.includes(name))return '';
  if(name.endsWith('.test.ts'))return 'unit';
  if(!name.endsWith('.integration.ts'))return '';
  const text=readFileSync(`tests/${name}`,'utf8');
  if(!text.includes('playwright'))return 'db';
  return text.includes('TEST_ORIGIN')?'attached':'browser';
};
if(!['unit','db','browser','attached'].includes(kind)){console.error('Say which: unit, db, browser or attached.');process.exit(2)}
const [part,parts]=(option('shard')||'1/1').split('/').map(Number);
const all=readdirSync('tests').filter(name=>kindOf(name)===kind),old=process.argv.includes('--old'),left=old?[]:all.filter(name=>OLD.includes(name));
if(left.length)console.log(`Left out, written for older screens (docs/STALE-TESTS.md): ${left.join(', ')}`);
const files=all.filter(name=>!left.includes(name)&&option('only').split(',').some(word=>name.includes(word))).sort().filter((_,index)=>index%parts===part-1);
const commands=readFileSync('package.json','utf8');
const logs='verify-output/tests';mkdirSync(logs,{recursive:true});

/** The app reads `.env.local` for every name that is not set. Set and empty, no test can reach the real database or a provider. */
const real=existsSync('.env.local')?[...readFileSync('.env.local','utf8').matchAll(/^([A-Z][A-Z0-9_]+)=/gm)].map(match=>match[1]):[];
const env:NodeJS.ProcessEnv={...process.env,...(kind==='browser'||kind==='attached'?Object.fromEntries(real.map(name=>[name,''])):{}),SMS_PROVIDER:'mock',};

/** Start one test app and learn its address and database from what it prints. */
let nextPort=3201;
const startApp=async()=>{
  const port=String(nextPort++),app=spawn('node_modules/.bin/tsx',['scripts/test-mode.ts'],{env:{...env,CENTER_DATA_MODE:'test',TEST_MODE_PORT:port,DATA_COLLECTION_ENABLED:'true',DUE_CLAIM_SECRET:'integration-only-due-claims-not-for-production-use'},detached:true});
  let log='';for(const stream of [app.stdout,app.stderr])stream.on('data',(chunk:Buffer)=>{log+=chunk;writeFileSync(`${logs}/app-${port}.log`,log)});
  const stop=()=>{try{process.kill(-app.pid!,'SIGTERM')}catch{/* already gone */}};process.once('exit',stop);
  for(let second=0;second<600&&app.exitCode===null;second++){
    if(/^TEST_MONGO_DB=/m.test(log)&&await fetch(`http://localhost:${port}/api/auth/csrf`).then(reply=>reply.ok,()=>false)){
      const said=(name:string)=>log.match(new RegExp(`^${name}=(\\S+)`,'m'))![1];
      return {stop,env:{TEST_ORIGIN:said('TEST_ORIGIN'),TEST_MONGO_URI:said('TEST_MONGO_URI'),TEST_MONGO_DB:said('TEST_MONGO_DB'),DUE_CLAIM_SECRET:'integration-only-due-claims-not-for-production-use'}};
    }
    await new Promise(next=>setTimeout(next,1000));
  }
  stop();console.error(log.split('\n').slice(-40).join('\n'));throw Error('The test app did not start.');
};
const run=async(name:string)=>{
 const app=kind==='attached'?await startApp():null;
 return new Promise<boolean>(resolve=>{
  const from=Date.now(),chunks:Buffer[]=[];
  // Server code needs the react-server condition; a file package.json runs without it keeps running without it.
  const plain=commands.includes(`tsx tests/${name}`);
  // A few older tests seed the normal database name of their own throwaway server; the app must read the same one.
  const mode=kind==='unit'||readFileSync(`tests/${name}`,'utf8').includes("dbName:'dictioncoaching'")?'':'test';
  const child=spawn('node_modules/.bin/tsx',[...(plain?[]:['--conditions=react-server']),`tests/${name}`],{env:{...env,...app?.env,CENTER_DATA_MODE:mode},detached:true});
  const timer=setTimeout(()=>{try{process.kill(-child.pid!,'SIGKILL')}catch{/* already gone */}},8*60_000);
  for(const stream of [child.stdout,child.stderr])stream.on('data',(chunk:Buffer)=>chunks.push(chunk));
  child.on('close',code=>{
    clearTimeout(timer);app?.stop();
    const text=Buffer.concat(chunks).toString();writeFileSync(`${logs}/${name}.log`,text);
    console.log(`${code===0?'PASS':'FAIL'} ${Math.round((Date.now()-from)/1000)}s ${name}`);
    if(code!==0)console.log(text.split('\n').filter(line=>line.trim()&&!/^\s+at /.test(line)).slice(-25).map(line=>`     ${line.slice(0,300)}`).join('\n'));
    resolve(code===0);
  });
 });
};
void (async()=>{
  const queue=[...files],failed:string[]=[],cores=availableParallelism();
  const width=Number(option('jobs'))||(kind==='unit'?Math.max(2,cores-2):kind==='db'?Math.max(2,Math.floor(cores/3)):Math.max(1,Math.floor(cores/5)));
  // The first one alone: its app makes the build that the others then reuse.
  if(kind==='attached'){const name=queue.shift();if(name&&!await run(name))failed.push(name)}
  await Promise.all(Array.from({length:width},async()=>{for(let name=queue.shift();name;name=queue.shift())if(!await run(name))failed.push(name)}));
  console.log(`\n${kind}: ${files.length-failed.length} of ${files.length} passed.${failed.length?` Failed: ${failed.sort().join(', ')}`:''}`);
  process.exit(failed.length?1:0);
})();
