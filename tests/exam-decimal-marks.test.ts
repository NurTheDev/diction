import assert from 'node:assert/strict';
import {Types} from 'mongoose';
import {CenterExamResult} from '../src/models/CenterRecords';
import {readMarkCell} from '../src/lib/exams/grid';
import {sumExamScores} from '../src/lib/exams/score';
import {calculateExam} from '../src/lib/center/exam-marks';

const exam=new Types.ObjectId(),student=new Types.ObjectId(),classGroup=new Types.ObjectId(),recordedBy=new Types.ObjectId();
const subjectIds=Array.from({length:2},()=>new Types.ObjectId());
const subjects=subjectIds.map((_id,index)=>({id:String(_id),full:index?30:50,pass:10}));
const marks=[{subject:subjects[0].id,obtained:0.1,absent:false},{subject:subjects[1].id,obtained:6.5,absent:false}];
const result=calculateExam(subjects,[{min:0,label:'F'}],marks);
assert.equal(result.total,6.6,'the exam engine preserves fractional totals');
assert.equal(sumExamScores([10,12,1,23,6.5,26]),78.5,
  'the six entered marks in the reported guest row add up without discarding 6.5');
const stored=new CenterExamResult({exam,student,classGroup,recordedBy,total:result.total,fullTotal:result.fullTotal,
  marks:marks.map(mark=>({...mark,subject:new Types.ObjectId(mark.subject)})),grade:result.grade,percentage:result.percentage});
assert.equal(stored.validateSync(),undefined,'the result model accepts a fractional exam total without changing fee validation');
assert.equal(stored.total,6.6);
const beyond=new CenterExamResult({exam,student,classGroup,recordedBy,total:6.555,fullTotal:80});
assert.ok(beyond.validateSync()?.errors.total,'a result total with more than two decimal places is refused');
const fractionalFull=new CenterExamResult({exam,student,classGroup,recordedBy,total:6.5,fullTotal:80.5});
assert.ok(fractionalFull.validateSync()?.errors.fullTotal,'the exam full mark is still a whole number');
assert.deepEqual(readMarkCell('৬.৫',30),{ok:true,obtained:6.5,absent:false});
console.log('Decimal marks: the reader, exam engine and persisted result schema agree on hundredths.');
