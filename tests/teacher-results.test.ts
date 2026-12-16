import assert from 'node:assert/strict';
import {teacherResultRows} from '../src/lib/exams/teacher-results';

const rows=teacherResultRows([
  {id:'a',name:'Jan',date:'2026-01-10',fullMarks:200,average:120,counted:20,passRate:80},
  {id:'c',name:'Mar',date:'2026-03-10',fullMarks:100,average:null,counted:0,passRate:null},
  {id:'b',name:'Feb',date:'2026-02-10',fullMarks:100,average:72.25,counted:18,passRate:88.9},
]);
assert.deepEqual(rows.map(row=>row.id),['c','b','a'],'newest first');
assert.equal(rows[0].averagePercent,null,'no marks yet → no average');
assert.equal(rows[0].change,null,'no pass rate → no change');
assert.equal(rows[1].averagePercent,72.3);
assert.equal(rows[1].change,8.9,'Feb vs Jan');
assert.equal(rows[2].averagePercent,60);
assert.equal(rows[2].change,null,'oldest has nothing to compare');
assert.equal(teacherResultRows([{id:'x',name:'x',date:'2026-01-01',fullMarks:0,average:10,counted:1,passRate:50}])[0].averagePercent,null,'zero full marks is not a division');
console.log('teacher-results: ok');
