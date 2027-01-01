import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runDailySteps} from '../src/lib/admin/daily-job-steps';
import {isNumericField, normalizeNumericDigits} from '../src/lib/forms/numeric-digits';
import {readStudentCounts, visibleRemovedFilter, studentDirectoryStatusFilter} from '../src/lib/center/student-counts';
import {CenterStudent} from '../src/models/CenterRecords';

async function main() {
  assert.equal(normalizeNumericDigits('১২৩.৪৫ / 67'), '123.45 / 67');
  assert.equal(isNumericField({type:'number',inputMode:'',name:''}), true);
  assert.equal(isNumericField({type:'tel',inputMode:'',name:''}), true);
  assert.equal(isNumericField({type:'text',inputMode:'decimal',name:''}), true);
  assert.equal(isNumericField({type:'text',inputMode:'',name:'monthlyFee'}), true);
  assert.equal(isNumericField({type:'text',inputMode:'',name:'schoolName'}), false);
  const numeric=readFileSync('src/components/forms/numeric-digit-inputs.tsx','utf8');
  assert.match(numeric,/beforeinput/);
  assert.match(numeric,/paste/);
  assert.match(numeric,/compositionend/);
  assert.match(numeric,/input\.value === previous/,'a native number editor reporting false success must not drop Bangla digits');
  assert.match(readFileSync('src/app/[locale]/layout.tsx','utf8'),/<NumericDigitInputs \/>/);

  const calls:string[]=[];
  const errors:string[]=[];
  const first=await runDailySteps({
    purge: async()=>{calls.push('purge');return 3},
    trim: async()=>{calls.push('trim');throw Error('temporary')},
    autoDue: async()=>{calls.push('autoDue');return 1},
  }, (name)=>errors.push(String(name)));
  const after=await runDailySteps({flush:async()=>{calls.push('flush');return 4}},(name)=>errors.push(String(name)));
  assert.deepEqual(first.failures,['trim']);
  assert.deepEqual(first.results,{purge:3,trim:null,autoDue:1});
  assert.deepEqual(after.results,{flush:4});
  assert.equal(calls.indexOf('flush') > calls.indexOf('autoDue'),true);
  assert.deepEqual(errors,['trim']);
  const route=readFileSync('src/app/api/admin/jobs/daily/route.ts','utf8');
  assert.match(route,/runDailySteps\(\{flush:/);
  assert.match(route,/failed\.length\?503:200/);

  const original=CenterStudent.countDocuments;
  try {
    const filters:unknown[]=[];
    (CenterStudent as typeof CenterStudent & {countDocuments: typeof original}).countDocuments = ((filter:unknown)=>{
      filters.push(filter);
      return Promise.resolve([7,2,1][filters.length-1]);
    }) as typeof original;
    assert.deepEqual(await readStudentCounts(),{total:10,active:7,held:2,removed:1,error:false});
    assert.deepEqual(filters[2],visibleRemovedFilter);
    assert.deepEqual(studentDirectoryStatusFilter('removed',false),visibleRemovedFilter);
    assert.deepEqual(studentDirectoryStatusFilter('',true),{
      $or:[{status:{$in:['active','on_hold']}},visibleRemovedFilter],
    });
    assert.deepEqual(studentDirectoryStatusFilter('',false),{status:{$ne:'removed'}});
    assert.match(readFileSync('src/components/admin/students/student-count-strip.tsx','utf8'),/\/admin\/students\?includeRemoved=1/);
    assert.match(readFileSync('src/app/[locale]/admin/students/page.tsx','utf8'),/removed: showAll/);
    (CenterStudent as typeof CenterStudent & {countDocuments: typeof original}).countDocuments = (()=>Promise.reject(Error('db unavailable'))) as typeof original;
    assert.deepEqual(await readStudentCounts(),{total:0,active:0,held:0,removed:0,error:true});
  } finally { CenterStudent.countDocuments=original; }
  const guard=readFileSync('src/components/admin/unsaved-form-guard.tsx','utf8');
  assert.match(guard,/beforeunload/);
  assert.match(guard,/popstate.*legacyPop/,'older browsers must intercept history before the app router');
  assert.match(guard,/admin:form-saved/);
  assert.match(guard,/dialog\.current\?\.showModal\(\)/);
  assert.match(guard,/onClose=\{\(\) => \{[\s\S]*?if \(dialog\.current\?\.open\) return;/,'a late close event must not clear a newer leave decision');
  assert.match(guard,/if \(!hasChanges\(\)\) return;/);
  assert.doesNotMatch(guard,/admin-unsaved-warning|window\.confirm/,'typing must not display a banner or a browser alert');
  assert.match(guard,/editorial-form\[data-unsaved-dirty/);
  const leadsUi=readFileSync('src/components/admin/leads/leads-ui.tsx','utf8');
  assert.match(leadsUi,/onSubmit=\{onSubmit\}\s*role="search"/,'visitor search is a navigation tool, not an unsaved edit');
  const editorial=readFileSync('src/components/admin/site/editorial-form.tsx','utf8');
  assert.match(editorial,/data-unsaved-dirty=\{dirty\|\|undefined\}/);
  assert.doesNotMatch(editorial,/window\.confirm\(w\('unsaved'\)\)/);
  const styles=readFileSync('src/styles/admin/ux-focused-pages.css','utf8');
  assert.match(styles,/\.admin-unsaved-dialog/);
  assert.doesNotMatch(styles,/\.admin-unsaved-warning/);
  console.log('Overview safety: student counts, localized numeric entry, leave-only unsaved dialog and independent daily steps.');
}
main().catch(error=>{console.error(error);process.exitCode=1});
