/** 1 January, as pure rules: who moves where, and what they pay. Run: npx tsx tests/new-year-rules.test.ts */
import assert from 'node:assert/strict';
import {nextPlace,placeOf} from '../src/lib/classes/class-catalog';
import {classNeedsOf,type NeedClass} from '../src/lib/classes/class-needs-rules';
import {joinsThisYear,keptShift,newFeeStep,newYearStep,newYearStudent,normalFee,sessionUndoMs} from '../src/lib/classes/new-year-rules';
import {classListOf,tidyClassList,type ListedClass} from '../src/lib/classes/class-list';
import {oneShift,shiftInClass} from '../src/lib/classes/class-shared';
import {rosterFilter,asExamStudent} from '../src/lib/exams/exam-roster';

// ---- places -------------------------------------------------------------------------------------------
const group=(level:string,year:number,bn='',id=level+year)=>({id,name:{bn:bn||level,en:level},level,year});
assert.deepEqual([group('Class 7',2026),group('SSC 2027',2026),group('SSC 2027',2027),group('SSC 2026',2027),group('Spoken',2026)].map(placeOf),['c7','c10','ssc',null,null]);
assert.deepEqual(['c1','c7','c9','c10','c11','c12','ssc','hsc',null].map(place=>nextPlace(place as never)),['c2','c8','c10','ssc','c12','hsc',null,null,null]);

// ---- money --------------------------------------------------------------------------------------------
const jan={year:2027,month:1},now=new Date('2026-12-31T19:00:00Z'),by={reason:'r',actor:'a',now};
const fee=(year:number,month:number,amount:number)=>({effectiveFrom:{year,month},amount});
const old=[fee(2026,1,1000)];
assert.deepEqual([normalFee({monthlyFee:900}),normalFee({monthlyFee:0,feeFree:true}),normalFee({monthlyFee:0}),normalFee({})],[900,0,null,null]);
const step=(history=old,was:number|null=1000,to=1200,paid:typeof jan|null=null,month=jan)=>{const row=newFeeStep(history,was,to,month,paid,by);return row&&[row.effectiveFrom.year,row.effectiveFrom.month,row.amount]};
assert.deepEqual(step(),[2027,1,1200],'the normal fee becomes the new class\'s fee');
assert.equal(step([fee(2026,1,700)]),null,'a special price is kept');
assert.equal(step(old,null),null,'without a normal fee in the old class nobody can say what is special');
assert.equal(step(old,1000,1000),null,'the same price needs no line');
assert.deepEqual(step(old,1000,0),[2027,1,0],'a free class costs nothing');
assert.deepEqual(step(old,1000,1200,{year:2027,month:2}),[2027,3,1200],'a paid month is never priced again');
assert.deepEqual(step(old,1000,1200,{year:2027,month:12}),[2028,1,1200]);
assert.equal(step([...old,fee(2027,2,1100)]),null,'a price a person planned wins');
assert.equal(step([fee(2025,1,800),fee(2026,6,1000)])?.[2],1200,'the price that runs in January counts');

// ---- one student ---------------------------------------------------------------------------------------
const from={id:'a',name:{bn:'৭ম'},fee:1000},to={id:'b',name:{bn:'৮ম'},fee:1200 as number|null};
const input={same:false,month:jan,year:2027,paid:null,...by};
const student={startMonth:{year:2026,month:3},feeHistory:old,classHistory:[]};
const moved=newYearStudent(student,from,to,input);
assert.deepEqual(moved.classHistory.map(row=>[row.classGroup,row.effectiveFrom.year,row.effectiveFrom.month]),[['a',2026,3],['b',2027,1]]);
assert.deepEqual(moved.feeHistory.map(row=>row.amount),[1000,1200]);
assert.equal(moved.feeWaiting,false);
const waits=newYearStudent(student,from,{...to,fee:null},input);
assert.deepEqual([waits.feeHistory.length,waits.feeWaiting],[1,true],'a class without a fee keeps the old price and remembers to change it');
assert.equal(newYearStudent({...student,feeHistory:[fee(2026,1,600)]},from,{...to,fee:null},input).feeWaiting,false,'a special price does not wait');
const joiner={startMonth:jan,feeHistory:[fee(2027,1,1000)],classHistory:[]};
assert.deepEqual([joinsThisYear(student,2027),joinsThisYear(joiner,2027)],[false,true]);
const stays=newYearStudent(joiner,from,to,{...input,same:true});
assert.deepEqual([stays.classHistory.map(row=>row.classGroup),stays.feeHistory.length],[['b'],1],'who starts in January is already in the right class, at the agreed price');
// "Class 9" said in December: the class he is in, or the class he is going to? Only the office knows (owner, 2026-12-29).
const came=(month:number,newYear?:{year:number;stays:boolean})=>({startMonth:{year:2026,month},feeHistory:old,classHistory:[],newYear});
assert.deepEqual([came(10),came(11),came(12),came(12,{year:2027,stays:true}),came(12,{year:2027,stays:false}),came(3,{year:2027,stays:true}),came(12,{year:2026,stays:true})].map(row=>newYearStep(row,2027)),['up','ask','ask','stays','up','stays','ask']);
assert.equal(newYearStep({startMonth:{year:2026,month:2},classHistory:[{classGroup:'a',effectiveFrom:{year:2026,month:12}}]},2027),'ask','put into the class by hand in December');
const early=newYearStudent(came(12),from,to,{...input,same:true}),repeats=newYearStudent(came(3),from,to,{...input,same:true});
assert.deepEqual([early.classHistory.map(row=>[row.classGroup,row.effectiveFrom.month]),early.feeHistory],[[['b',12]],old],'he never sat in last year\'s class, and pays what was agreed');
assert.deepEqual(repeats.classHistory.map(row=>[row.classGroup,row.effectiveFrom.month]),[['a',3],['b',1]],'who repeats a class did sit in it');
assert.deepEqual([keptShift('evening',['morning']),keptShift('',['morning']),keptShift('general',['morning','day']),keptShift(undefined,[])],['evening','morning','','']);
assert.deepEqual([sessionUndoMs(),sessionUndoMs(true)],[86400000,7*86400000]);
assert.equal(shiftInClass('day',{shifts:['morning']}),'');assert.equal(shiftInClass('day',{shifts:['morning','day']}),'day');
assert.equal(oneShift('general'),'');

// ---- the one class list -------------------------------------------------------------------------------
const names=Object.fromEntries([...Array.from({length:12},(_,at)=>[`c${at+1}`,{bn:`শ্রেণি ${at+1}`,en:`Class ${at+1}`}]),['ssc',{bn:'এসএসসি মডেল টেস্ট',en:'SSC Model Test'}],['hsc',{bn:'এইচএসসি মডেল টেস্ট',en:'HSC Model Test'}]]) as never;
const words={morning:'সকাল',day:'দুপুর',evening:'বিকাল',night:'রাত'},shifts={bn:words,en:words};
const row=(level:string,year:number,extra:Partial<ListedClass>={}):ListedClass=>{const item=group(level,year,extra.name?.bn||'',extra.id);return {...item,...extra,place:placeOf(item)}};
const all=[...[2027,2026].flatMap(year=>['Class 6','Class 7','Class 10'].map(level=>row(level,year))),row('SSC 2026',2026),row('SSC 2027',2027),row('Spoken',2026)];
assert.deepEqual(tidyClassList(all,2026,names,shifts,()=>false).map(item=>item.name.en),['Class 6','Class 7','Class 10','SSC Model Test','Spoken'],'each class once, no year, the center\'s own classes last');
assert.deepEqual(tidyClassList(all,2026,names,shifts,item=>item.id==='Class 62027').map(item=>item.name.en).filter(name=>name?.startsWith('Class 6')),['Class 6','Class 6 (2027)'],'a class of another year with students says which one it is');
assert.deepEqual(classListOf(all,2027,names,shifts).map(item=>[item.name.en,item.year]).slice(0,4),[['Class 6',2027],['Class 7',2027],['Class 10',2027],['SSC Model Test',2027]]);
const twins=[row('Class 8',2026,{id:'m',shifts:['morning']}),row('Class 8',2026,{id:'e',shifts:['evening']})];
assert.equal(new Set(tidyClassList(twins,2026,names,shifts,()=>false).map(item=>item.name.bn)).size,2,'two of one class are told apart by their shift');

// ---- what needs a person ------------------------------------------------------------------------------
const need=(level:string,year:number,students:number,price=0):NeedClass=>({...group(level,year),fee:price,free:false,students});
const roll=[need('Class 7',2026,20,1000),need('Class 8',2026,0,1100),need('Class 10',2026,5,1500),need('SSC 2026',2026,3,1500),need('Class 8',2027,0),need('Class 9',2027,0),need('SSC 2027',2027,0)];
const december=classNeedsOf(roll,{year:2026,month:12});
assert.deepEqual([december.fees.year,december.fees.rows.map(item=>[item.name.en,item.students,item.last])],[2027,[['Class 8',20,1100],['SSC 2027',5,1500]]],'in December: next year\'s classes that will get students, last year\'s fee ready');
assert.deepEqual([december.finished.map(item=>item.students),december.behind.count],[[3],0]);
const january=classNeedsOf([need('Class 7',2026,2,1000),need('SSC 2026',2026,3,1500),need('Class 8',2027,20),need('Class 9',2027,0)],{year:2027,month:1});
assert.deepEqual([january.fees.rows.map(item=>item.name.en),january.behind,january.finished.length],[['Class 8'],{count:2,id:'Class 72026'},1]);
assert.equal(classNeedsOf([need('SSC 2027',2027,9,1)],{year:2027,month:3}).finished.length,0,'not before its exam season is over');

// ---- an exam keeps its students ------------------------------------------------------------------------
const exam={examShift:'',movedStudents:[{student:'s1',classGroup:'a',examShift:'morning'}]};
assert.deepEqual(rosterFilter(exam,['a']),{$or:[{classGroup:{$in:['a']}},{_id:{$in:['s1']}}]});
assert.deepEqual(rosterFilter({...exam,examShift:'evening'},['a']),{classGroup:{$in:['a']},examShift:'evening'},'another shift\'s exam does not get them');
assert.deepEqual(rosterFilter({},['a']),{classGroup:{$in:['a']}});
assert.equal(asExamStudent(exam,{_id:'s1',classGroup:'b'}).classGroup,'a');
assert.equal(asExamStudent(exam,{_id:'s2',classGroup:'b'}).classGroup,'b');
console.log('new-year-rules: ok');
