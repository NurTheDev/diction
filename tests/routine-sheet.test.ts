/** The routine spreadsheet: reading boxes the way the office writes them, and what a sheet would change. Pure. */
import assert from 'node:assert/strict';
import {SAVED_SHIFT_WORDS} from '../src/lib/classes/class-shared';
import {findSubject,planSheet,readTime,shortNames,writeGrid,writeTime,type Grid,type SheetLesson,type SheetNames,type SheetTable,type StoredDay} from '../src/lib/routine/sheet-grid';
import {sheetScript,type SheetWords} from '../src/lib/routine/sheet-script';
import bn from '../src/messages/bn.json';
import en from '../src/messages/en.json';

/* ── times, as written in the April 2026 sheet ── */
const range=(text:string)=>{const time=readTime(text);return time&&[time.start,time.end]};
assert.deepEqual(range('9:20-10:10'),['09:20','10:10']);
assert.deepEqual(range('12:10-1:00'),['12:10','13:00']);
assert.deepEqual(range('3:30-4.20'),['15:30','16:20']);
assert.deepEqual(range('5:10-6.00'),['17:10','18:00']);
assert.deepEqual(range('11:00 – 12:00'),['11:00','12:00']);
assert.deepEqual(range('6:30-7:20 pm'),['18:30','19:20']);
assert.deepEqual(range('11:30-12:30 pm'),['11:30','12:30']);
assert.deepEqual(range('৯:২০-১০:১০'),null,'the caller folds the digits first');
assert.deepEqual(range('(8.00)'),['08:00','']);
assert.equal(readTime('10:00-9:00'),null);assert.equal(readTime('25:10'),null);assert.equal(readTime('9:75'),null);
for(let minute=0;minute<1440;minute+=5){const clock=`${String(Math.floor(minute/60)).padStart(2,'0')}:${String(minute%60).padStart(2,'0')}`;assert.equal(readTime(writeTime(clock))!.start,clock,`${clock} survives`)}

/* ── names ── */
assert.deepEqual(shortNames([{id:'1',name:'Zahid Mahmud'},{id:'2',name:'Zakir Mia'},{id:'3',name:'করিম উদ্দিন'},{id:'4',name:'Salma'}]).map(row=>row.short),['Z.M','Zakir Mia','করিম','Salma']);
assert.equal(shortNames([{id:'1',name:'Zahid Mahmud'}],new Map([['1','ZMD']]))[0].short,'ZMD','the office chose this one');
const names:SheetNames={teachers:[{id:'a'.repeat(24),name:'Zahid Mahmud',short:'Z.M'},{id:'b'.repeat(24),name:'Salma Begum',short:'S.B'},{id:'',name:'New Person',short:'N.P'}],
  subjects:[{bn:'গণিত',en:'Mathematics',short:'Math'},{bn:'বাংলা',en:'Bangla',short:'Bangla'},{bn:'সাধারণ বিজ্ঞান',en:'General Science',short:'GS'},{bn:'রসায়ন',en:'Chemistry',short:'Chemistry'}]};
const [Z,S]=names.teachers.map(row=>row.id);
assert.equal(findSubject('gs',names.subjects)?.bn,'সাধারণ বিজ্ঞান');
assert.equal(findSubject('Chem',names.subjects)?.bn,'রসায়ন');
assert.equal(findSubject('Bangla 2nd',names.subjects),undefined,'a named paper is never turned into the plain subject');

/* ── a week written and read back is the same week ── */
const [MORNING,DAY]=SAVED_SHIFT_WORDS,lesson=(start:string,end:string,subject:number,teacher='',room='1201',group=''):SheetLesson=>({start,end,subjectBn:names.subjects[subject].bn,subjectEn:names.subjects[subject].en,teacher,room,group});
const stored:StoredDay[]=[
  {classId:'c8',shift:MORNING,weekday:0,dayType:'class',lessons:[lesson('09:20','10:10',0,Z),lesson('10:10','11:00',1,S)]},
  {classId:'c8',shift:MORNING,weekday:1,dayType:'exam',lessons:[lesson('09:20','10:10',2,S)]},
  {classId:'c8',shift:MORNING,weekday:2,dayType:'class',lessons:[lesson('09:20','10:10',1,S),lesson('10:10','11:00',0,Z)]},
  {classId:'c8',shift:MORNING,weekday:6,dayType:'class',lessons:[lesson('12:50','13:40',0,Z,'2104'),lesson('13:40','14:45',1,S,'')]},
  {classId:'c8',shift:MORNING,weekday:5,dayType:'off',lessons:[lesson('09:20','10:10',0,Z)]},
  {classId:'c9',shift:DAY,weekday:0,dayType:'class',lessons:[lesson('12:30','13:20',1,S,'1201',''),lesson('13:20','14:10',3,Z,'1201','science'),lesson('13:20','14:10',0,S,'1203','commerce')]},
];
const week=(classId:string,group:string)=>Array.from({length:7},(_,weekday)=>{const day=stored.find(row=>row.classId===classId&&row.weekday===weekday);
  return {type:day?.dayType||'off' as const,lessons:!day||day.dayType==='off'?[]:day.lessons.filter(row=>!row.group||!group||row.group===group)}});
const table=(classId:string,shift:string,group:SheetTable['group'],titles:string[],start:string[]):SheetTable=>({classId,shift,group,titles,room:'1201',days:week(classId,group),
  slots:start.map(row=>{const [a,b]=row.split('-');return {start:a,end:b}})});
const tables=[table('c8',MORNING,'',['Class 8 (Morning)'],['09:20-10:10','10:10-11:00','11:00-11:50']),
  table('c9',DAY,'science',['Class 9 (Day) Science'],['12:30-13:20','13:20-14:10']),table('c9',DAY,'commerce',['Class 9 (Day) Commerce','Class 9 (Day) BS'],['12:30-13:20','13:20-14:10'])];
const made=()=>writeGrid([[tables[0]],[tables[1],tables[2]]],names).grid.map(row=>[...row]);
const plan=(grid:Grid,was=stored)=>planSheet(grid,tables,names,was);
const grid=made();
assert.deepEqual(grid.slice(0,4).map(row=>row.slice(0,4)),[['Class 8 (Morning)','','',''],['Room','1201','',''],['Day','9:20-10:10','10:10-11:00','11:00-11:50'],['Saturday','Math (Z.M) 12:50 #2104','Bangla (S.B) 1:40-2:45 #-','']]);
assert.deepEqual(grid[5].slice(0,4),['Monday','GS (S.B)','Exam','Exam']);
const same=plan(grid);
assert.deepEqual(same.marks,[]);assert.deepEqual(same.changes,[],'bringing the routine and sending it back changes nothing');

/* ── one box changed ── */
const at=(rows:Grid,text:string,row=0)=>{const col=rows.findIndex((line,index)=>index>=row&&line.includes(text));return {row:col,col:rows[col].indexOf(text)}};
const edit=(row:number,col:number,text:string)=>{const next=made();next[row][col]=text;return next};
let out=plan(edit(4,1,'Bangla (SB)'));
assert.deepEqual(out.changes.map(row=>[row.weekday,row.added.length,row.removed.length,row.lessons.length]),[[0,1,1,2]]);
assert.equal(out.changes[0].added[0].teacher,S);

/* ── the same teacher in two classes at one time: both boxes, and a class that is not in the sheet counts too ── */
out=plan(edit(4,3,'GS (S.B) 12:30'));
const two=out.marks.filter(mark=>mark.code==='clashTeacher');
assert.ok(two.some(mark=>mark.row===4&&mark.col===3&&mark.params.who==='Salma Begum'&&mark.params.other==='Class 9 (Day) Science'));
assert.ok(two.some(mark=>mark.row>10),'the other class turns red as well');
out=plan(edit(4,1,'Math (Z.M)'),[...stored,{classId:'c7',shift:MORNING,weekday:0,dayType:'class',lessons:[lesson('09:30','10:00',0,Z,'9')]}]);
assert.equal(out.marks.filter(mark=>mark.code==='clashTeacher').length,1);
assert.deepEqual(out.changes,[],'a class the sheet does not have stays as it is');

/* ── departments: one lesson in every table is the whole class; in one table it is that department ── */
const nine=at(made(),'Class 9 (Day) Science'),sunday=nine.row+4;
let both=made();both[sunday][nine.col+2]='GS (S.B)';both[sunday][nine.col+4+2]='GS (S.B)';
assert.deepEqual(plan(both).changes[0].lessons.map(row=>[row.start,row.group]),[['12:30',''],['13:20','']]);
both=made();both[sunday][nine.col+1]='GS (S.B)';
assert.deepEqual(plan(both).changes[0].lessons.map(row=>[row.start,row.subjectEn,row.group]),[['12:30','Bangla','commerce'],['12:30','General Science','science'],['13:20','Mathematics','commerce'],['13:20','Chemistry','science']]);
const only=made().map(row=>row.slice(0,nine.col+3));
assert.deepEqual(plan(only).changes,[],'a department without a table keeps its lessons');

/* ── an emptied day becomes a day off; Exam turns it into an exam day ── */
const empty=made();empty[4].fill('',1,4);
assert.deepEqual(plan(empty).changes.map(row=>[row.before,row.type,row.removed.length]),[['class','off',2]]);
const exam=made();exam[4].fill('Exam',1,4);
assert.deepEqual(plan(exam).changes.map(row=>row.type),['exam']);

/* ── nothing unreadable is skipped in silence ── */
for(const [box,code] of [['Mtah (Z.M)','subject'],['Math (Q.Q)','teacher'],['(Z.M)','box'],['Math (N.P)','teacherNew']] as const)
  assert.deepEqual(plan(edit(4,3,box)).marks.map(mark=>[mark.code,mark.kind,mark.row,mark.col]),[[code,'error',4,3]],box);
assert.deepEqual(plan(edit(4,2,'GS (S.B) 9:30')).marks.map(mark=>mark.code),['overlap']);
assert.deepEqual(plan(edit(2,3,'11.00')).marks.map(mark=>mark.code),['time']);
const title=edit(0,0,'Class 88 (Morning)');assert.deepEqual(plan(title).marks.map(mark=>mark.code),['title']);
assert.equal(plan(edit(0,0,'Class-8 (Morning) (Room-1201)')).marks.length,0,'the old way of writing a heading works');
const beside=made();beside.forEach(row=>row.push(...Array(3).fill('')));beside[4][4]='Math (Z.M)';assert.deepEqual(plan(beside).marks.map(mark=>mark.code),['noTime']);
const twice=made();twice[nine.row][nine.col]='Class 8 (Morning)';assert.ok(plan(twice).marks.some(mark=>mark.code==='titleTwice'));

/* ── the pasted script runs, against a small stand-in for Google's own objects ── */
for(const [locale,messages] of [['bn',bn],['en',en]] as const){
  const words=messages.routine.sheet.script as unknown as SheetWords,source=sheetScript({token:'f'.repeat(48),url:'https://example.test/api/routine-sheet',locale,words});
  type Cell={note:string;back:string|null};
  const cells=new Map<string,Cell>(),cell=(key:string)=>cells.get(key)||cells.set(key,{note:'',back:null}).get(key)!;
  const sent:{action:string;grid:Grid;names:Grid}[]=[],tab=(name:string,rows:Grid)=>{
    const chain=(key:string):Record<string,unknown>=>new Proxy({},{get:(_,verb)=>verb==='getA1Notation'?()=>key:verb==='getDisplayValues'?()=>rows:verb==='getNotes'?()=>rows.map((row,r)=>row.map((_,c)=>cell(`${r+1}:${c+1}`).note))
      :verb==='setNote'?(note:string)=>{cell(key).note=note}:()=>chain(key)});
    return new Proxy({},{get:(_,verb)=>verb==='getName'?()=>name:verb==='getRange'?(r:number|string,c?:number)=>chain(c===undefined?String(r):`${r}:${c}`):verb==='getDataRange'?()=>chain('all'):verb==='getMaxRows'||verb==='getMaxColumns'?()=>1000
      :verb==='getRangeList'?(keys:string[])=>{const list={setBackground:(back:string|null)=>{for(const key of keys)cell(key).back=back;return list},clearNote:()=>{for(const key of keys)cell(key).note='';return list}};return list}:()=>undefined});
  };
  const tabs:Record<string,unknown>={Routine:tab('Routine',[['a','b'],['c','d']]),Names:tab('Names',[['x']])};
  let marks=[{row:1,col:0,kind:'clash',note:'two'},{row:1,col:0,kind:'error',note:'more'},{row:0,col:1,kind:'error',note:'what'}];
  const google={SpreadsheetApp:{getActive:()=>({getSheetByName:(name:string)=>tabs[name]||null,toast:()=>undefined,getNumSheets:()=>2})},
    UrlFetchApp:{fetch:(_:string,ask:{payload:string})=>{sent.push(JSON.parse(ask.payload));return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({marks,names:[]})}}},
    PropertiesService:{getDocumentProperties:()=>{const held=new Map<string,string>();return {setProperty:(k:string,v:string)=>held.set(k,v),getProperty:(k:string)=>held.get(k)}}},
    LockService:{getDocumentLock:()=>({tryLock:()=>true,releaseLock:()=>undefined})},Utilities:{getUuid:()=>'u'}};
  const run=new Function(...Object.keys(google),`${source}\nreturn {changed:changed,start:start,fetchRoutine:fetchRoutine,sendRoutine:sendRoutine};`)(...Object.values(google)) as {changed:(event:unknown)=>void};
  const event=(name:string)=>({range:{getSheet:()=>({getName:()=>name})}});
  run.changed(event('Ruff'));assert.equal(sent.length,0,'a rough tab is nobody\'s business');
  run.changed(event('Routine'));
  assert.deepEqual([sent[0].action,sent[0].grid,sent[0].names],['check',[['a','b'],['c','d']],[['x']]]);
  assert.equal(cell('2:1').back,'#f4b6b6');assert.equal(cell('1:2').back,'#ffe08a');assert.match(cell('2:1').note,/two\n.*more/);
  marks=[];run.changed(event('Routine'));assert.equal(cell('2:1').back,null,'corrected, so the colour goes');assert.equal(cell('2:1').note,'');
}
console.log('Routine sheet: times, names, a faithful round trip, departments, clashes, unreadable boxes and the script.');
