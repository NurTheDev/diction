import assert from 'node:assert/strict';
import {readMonthlyCard,withMonthlyDeadline} from '../src/lib/progress/monthly-card';
import {progressStatusCounts} from '../src/lib/progress/counts';

const scope={userId:'fixture',role:'admin',classes:null,publish:true};
const entry=(i:number)=>({id:`class-${i}`,name:{bn:`Class ${i}`,en:`Class ${i}`},shift:'morning',year:2026});
const rows=[{report:{published:{}}},{report:{published:null}},{report:null}];
let reads=0;
const fixture=(n:number,students=async(_id:string)=>rows)=>({
  classes:async()=>Array.from({length:n},(_,i)=>entry(i)),
  students:async(_scope:unknown,id:string)=>{reads++;return students(id)},
});
async function run(n:number,students?:(id:string)=>Promise<typeof rows>){
  reads=0;
  return readMonthlyCard(scope,'2026-12',40,5,fixture(n,students) as any);
}

async function main(){
  assert.deepEqual(await run(0),{kind:'empty',entries:0});
  assert.equal(reads,0,'zero entries never reads a roster');
  const one=await run(1);
  assert.equal(one.kind,'totals');
  if(one.kind==='totals'){
    assert.deepEqual(
      {total:one.total,published:one.published,draft:one.draft,notStarted:one.notStarted},
      progressStatusCounts(rows),
    );
    // Same predicates used by ProgressEntry for published and submitted counts.
    assert.equal(one.published,rows.filter(row=>!!row.report?.published).length);
    assert.equal(one.published+one.draft,rows.filter(row=>!!row.report).length);
    assert.equal(one.pending[0].count,2);
  }
  assert.equal(reads,1);
  const forty=await run(40);
  assert.equal(forty.kind,'totals');
  if(forty.kind==='totals')assert.deepEqual({total:forty.total,published:forty.published},{total:120,published:40});
  assert.equal(reads,40);
  assert.deepEqual(await run(41),{kind:'limit',entries:41});
  assert.equal(reads,0,'limit checked before any roster call');
  assert.deepEqual(await run(1,async()=>[]),{kind:'empty',entries:1});

  reads=0;let active=0,maxActive=0;
  await readMonthlyCard(scope,'2026-12',40,5,fixture(40,async()=>{
    active++;maxActive=Math.max(maxActive,active);
    await new Promise(resolve=>setTimeout(resolve,2));active--;
    return rows;
  }) as any);
  assert.equal(maxActive,5,'at most five concurrent roster calls');
  assert.equal(reads,40);

  reads=0;
  await assert.rejects(()=>run(3,async()=>{if(reads===2)throw Error('fixture failure');return rows}),/fixture failure/);
  // The coordinator rejects the entire card, never returns partial totals from the other workers.
  await assert.rejects(()=>withMonthlyDeadline(()=>new Promise(()=>{}),5),/MONTHLY_CARD_TIMEOUT/);
  const ranked=await run(4,async id=>Array.from({length:Number(id.slice(-1))+1},()=>({report:null})));
  if(ranked.kind==='totals')assert.deepEqual(ranked.pending.map(row=>row.id),['class-3','class-2','class-1']);
  else assert.fail('ranked fixture must return totals');
  console.log('monthly dashboard card fixtures passed');
}
main().catch(error=>{console.error(error);process.exitCode=1});
