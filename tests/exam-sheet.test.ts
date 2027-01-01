/** The exam spreadsheet: reading a month the way the office writes it, and what it would change. Pure. */
import assert from 'node:assert/strict';
import {DEFAULT_SUBJECT_PLAN as plan,type StudentGroup} from '../src/lib/exams/subject-groups';
import {lineKey} from '../src/lib/exam-routine/rules';
import {monthOfGrid,planExamSheet,readDate,shortSubject,subjectOf,tablesOf,writeExamGrid,type ExamLine,type Grid,type SheetPlace,type StoredLine} from '../src/lib/exam-routine/sheet-grid';
import {examSheetScript,type ExamSheetWords} from '../src/lib/exam-routine/sheet-script';
import {SHEET_TOOLS,sheetScript,type SheetWords} from '../src/lib/routine/sheet-script';
import bn from '../src/messages/bn.json';
import en from '../src/messages/en.json';

/* ── dates and subjects, as written in the 2026 tabs ── */
for(const [typed,iso] of [['6/10/2026','2026-10-06'],['12.01.26','2026-01-12'],['০৬-০২-২০২৭','2027-02-06'],['31/2/2027',''],['2/2027',''],['Monday','']])assert.equal(readDate(typed),iso,typed);
const name=(typed:string)=>subjectOf(typed,plan).name;
assert.deepEqual(['GS','HM','BE','BGS','Math','English 1st','English 2nd Paper','বাংলা','Religion'].map(name),['সাধারণ বিজ্ঞান','উচ্চতর গণিত','ব্যবসায় উদ্যোগ','বাংলাদেশ ও বিশ্বপরিচয়','গণিত','ইংরেজি ১ম পত্র','ইংরেজি ২য় পত্র','বাংলা','ধর্ম'].map(word=>word.normalize('NFC')));
assert.deepEqual(subjectOf('Civics/Eco',plan),{id:'civicseco',name:'Civics/Eco',known:false});
for(const typed of ['GS','HM','BE','BGS','Math','English 1st','Bangla 2nd','Physics','Finance','ICT'])assert.equal(subjectOf(shortSubject(name(typed),plan),plan).id,subjectOf(typed,plan).id,`${typed} survives being written`);
assert.equal(lineKey('গণিত',['science','arts']),lineKey('গণিত',['arts','science']));assert.notEqual(lineKey('গণিত',['arts']),lineKey('গণিত'));

/* ── a month of two classes ── */
const place=(classId:string,grade:number,shift:string,word:string,more:Partial<SheetPlace>={}):SheetPlace=>({classId,shift,names:[`Class ${grade}`,`ক্লাস ${grade}`],shiftNames:[word,...word==='Day'?['Noon']:[]],split:grade>8,students:[],holidays:[],offDays:[],lines:[],...more});
const places=(more:Record<string,Partial<SheetPlace>>={})=>[place('c5',5,'morning','Morning',more.c5),place('c8',8,'morning','Morning',more.c8),place('c8',8,'day','Day',more.c8d),
  ...[9,10].flatMap(grade=>[place(`c${grade}`,grade,'morning','Morning',more[`c${grade}`]),place(`c${grade}`,grade,'day','Day',more[`c${grade}d`])])];
/** Tables beside each other, three columns each, as in the sheet. */
const sheet=(...tables:[string,...[string,string,string?][]][]):Grid=>{
  const high=Math.max(...tables.map(table=>table.length))+3;
  return Array.from({length:high},(_,row)=>tables.flatMap(([title,...lines])=>{
    const cells=row===0?['Diction Coaching Center']:row===1?['Monthly Exam Routine']:row===2?[title]:row===3?['Date','Subject','Syllabus']:lines[row-4]||[];
    return [...Array.from({length:3},(_,col)=>cells[col]||''),''];
  }));
};
const TODAY='2027-01-20',read=(grid:Grid,more={},today=TODAY)=>planExamSheet(grid,places(more),plan,today);
const codes=(out:ReturnType<typeof read>)=>out.marks.map(mark=>`${mark.kind}:${mark.code}`);
const added=(out:ReturnType<typeof read>,classId:string,shift='morning')=>out.changes.filter(row=>row.classId===classId&&row.shift===shift).flatMap(row=>row.added.map(line=>[line.date.slice(8),shortSubject(line.subject,plan),line.groups.join('+')].join(' ').trim()));

let out=read(sheet(['Class- 5 (Morning)',['6/2/2027','Bangla','ধ্বনি'],['6/2/2027','Math 100/33'],['13/2/2027','GS','Chapter 2']],['Class-8 (Noon)',['7/2/2027','English']]));
assert.deepEqual(codes(out),[]);assert.deepEqual([out.month,out.tables,out.lines,out.noSyllabus],['2027-02',2,4,2]);
assert.deepEqual(out.changes.map(row=>[row.classId,row.shift,row.added.length]),[['c5','morning',3],['c8','day',1]],'a class without a table is left alone');
assert.deepEqual(out.changes[0].added.map(line=>[line.subject,line.fullMarks,line.passMarks]),[['বাংলা',30,10],['গণিত',100,33],['সাধারণ বিজ্ঞান',30,10]]);

/* ── departments: one line where they agree, one each where the date or the syllabus differs ── */
out=read(sheet(['Class- 9 (Morning)',['6/2/2027','Bangla','A'],['13/2/2027','Math','Chapter 1'],['20/2/2027','Physics'],['20/2/2027','English','E']],
  ['Class- 9 (Morning)BS',['6/2/2027','Bangla','a'],['13/2/2027','Math','Chapter 2'],['20/2/2027','Accounting'],['27/2/2027','English','E']],
  ['Class- 9 (Morning) Arts',['6/2/2027','Bangla'],['13/2/2027','Math','Chapter 2'],['20/2/2027','History'],['20/2/2027','English','E']]));
assert.deepEqual(codes(out),[]);
assert.deepEqual(added(out,'c9').sort(),['06 Bangla','13 Math commerce+arts','13 Math science','20 Accounting','20 English science+arts','20 History','20 Physics','27 English commerce']);
out=read(sheet(['Class- 9-10 (Arts)',['6/2/2027','History'],['13/2/2027','Civics/Eco'],['20/2/2027','Bangla']]));
assert.deepEqual(codes(out),['clash:unknown']);
for(const [classId,shift] of [['c9','morning'],['c9','day'],['c10','morning'],['c10','day']])assert.deepEqual(added(out,classId,shift),['06 History','13 Civics/Eco arts','20 Bangla arts'],'Arts of both classes in every shift, and nobody else');
out=read(sheet(['Class 9-10 Arts',['6/2/2027','History']],['Class 9 (Morning) Arts',['7/2/2027','Geography']]));
assert.deepEqual([added(out,'c9'),added(out,'c9','day')],[['07 Geography'],['06 History']],'the heading with the shift says more');

/* ── nothing unreadable is skipped in silence ── */
const one=(...row:[string,string,string?])=>codes(read(sheet(['Class 5 (Morning)',['6/2/2027','Bangla','x'],['20/2/2027','English','x'],row])));
for(const [row,code] of [[['7.2','Math'],'error:date'],[['Sunday','Math'],'error:date'],[['','Math'],'error:noDate'],[['7/2/2027',''],'error:noSubject'],[['7/3/2027','Math'],'error:otherMonth'],[['7/2/2027','Math 30/40'],'error:marks'],
  [['6/2/2027','বাংলা'],'error:twice'],[['7/2/2027','Math','x'.repeat(1201)],'error:long'],[['7/2/2027','Mtah'],'clash:unknown']] as [[string,string,string?],string][])assert.deepEqual(one(...row),[code],row.join(' | ').slice(0,60));
const bad=read(sheet(['Class 5 (Morning)',['6/2/2027','Bangla']],['Class- 8 (MCPSC)',['6/2/2027','Math']]));
assert.deepEqual(bad.marks.map(mark=>[mark.code,mark.row,mark.col,mark.params.title]),[['title',2,4,'Class- 8 (MCPSC)']]);
assert.deepEqual(codes(read(sheet(['Class 5 (Morning)',['6/2/2027','Bangla']],['Class 5 (Morning)',['7/2/2027','Math']]))),['error:titleTwice']);
assert.deepEqual(codes(read(sheet(['Class 5 (Morning)',['6/2/2027','Bangla']],['Class 8 (Day)',['','Math'],['','English']]))),['clash:noDates'],'a table still empty of dates is left out, and says so');
assert.deepEqual(codes(read([['hello']])),['error:empty']);
const old=read(sheet(['Class 5 (Morning)',['6/12/2026','Bangla']]));assert.deepEqual([codes(old),old.changes],[['error:oldMonth'],[]],'a tab of last year changes nothing');
assert.deepEqual(codes(read(sheet(['Class 5 (Morning)',['6/2/2027','Bangla'],['7/2/2027','Math']]),{c5:{holidays:['2027-02-06'],offDays:[0]}})),['clash:holiday','clash:offDay']);
assert.deepEqual(codes(read(sheet(['Class 5 (Morning)',['6/2/2027','Bangla']]),{},'2027-02-10')),['clash:past']);
assert.deepEqual(read(sheet(['Class 9 (Morning) BS',['6/2/2027','Finance']]),{c9:{students:['commerce','arts']}}).marks.map(mark=>[mark.code,mark.params.group]),[['noTable','arts']]);
assert.deepEqual(new Set(codes(read(sheet(['Class 5 (Morning)',...['Bangla','Math','English','GS','BGS','ICT'].map(subject=>['6/2/2027',subject] as [string,string])])))),new Set(['clash:manyADay']));

/* ── beside what the website has ── */
let ids=0;
const stored=(date:string,subject:string,more:Partial<StoredLine>={}):StoredLine=>({id:`l${++ids}`,revision:0,locked:false,date:`2027-02-${date}`,subject,syllabus:'',fullMarks:30,passMarks:10,groups:[],...more});
const c5={lines:[stored('06','বাংলা',{syllabus:'written on the website',fullMarks:50,passMarks:17}),stored('06','গণিত'),stored('13','ইংরেজি'),stored('20','ধর্ম',{locked:true}),stored('27','ICT')]};
out=read(sheet(['Class 5 (Morning)',['6/2/2027','Bangla'],['14/2/2027','Math','Chapter 3'],['13/2/2027','English'],['20/2/2027','GS']]),{c5});
assert.deepEqual(out.changes.map(row=>[row.added.map(line=>line.subject),row.edited.map(edit=>[edit.before.subject,edit.after.date,edit.after.syllabus]),row.removed.map(line=>line.line.subject)]),[[['সাধারণ বিজ্ঞান'],[['গণিত','2027-02-14','Chapter 3']],['ICT']]],
  'an empty box erases no syllabus and no marks, a moved exam moves, a row that is gone goes');
assert.deepEqual(out.kept.map(row=>row.line.subject),['ধর্ম'],'an exam with marks stays, and the page says so');
out=read(sheet(['Class 5 (Morning)',['20/2/2027','Religion 50/17','new syllabus']]),{c5:{lines:[stored('20','ধর্ম',{locked:true})]}});
assert.deepEqual([codes(out),out.changes[0].edited[0].after.fullMarks,out.changes[0].edited[0].after.syllabus],[['clash:locked'],30,'new syllabus']);

/* ── a department without a table keeps its exams ── */
const ten=()=>({lines:[stored('06','বাংলা',{syllabus:'A'}),stored('06','পদার্থবিজ্ঞান'),stored('13','ইতিহাস'),stored('20','ইংরেজি')]});
const after=(tab:Grid,more:Partial<SheetPlace>)=>{const [change,...none]=read(tab,{c10:more}).changes;assert.equal(none.length,0);
  return {added:change.added.map(row=>`${row.date.slice(8)} ${row.subject} ${row.groups.join('+')}`.trim()),edited:change.edited.map(edit=>`${edit.before.subject} ${edit.before.date.slice(8)}>${edit.after.date.slice(8)} ${edit.after.groups.join('+')}`.trim()),removed:change.removed.map(row=>row.line.subject)}};
const artsOnly=sheet(['Class 10 (Morning) Arts',['6/2/2027','Bangla','A'],['14/2/2027','History'],['27/2/2027','English']]);
for(const students of [[],['science','arts']] as StudentGroup[][])assert.deepEqual(after(artsOnly,{...ten(),students}),
  {added:['27 ইংরেজি arts'],edited:['ইতিহাস 13>14',`ইংরেজি 20>20 ${students.length?'science':'science+commerce'}`],removed:[]},'Physics stays, Bangla stays one exam, only Arts has English on another day');
assert.deepEqual(after(sheet(['Class 10 (Morning) Arts',['6/2/2027','Bangla','A'],['20/2/2027','English']]),ten()),{added:[],edited:[],removed:['ইতিহাস']},'what was for Arts only goes');

/* ── the month written out and read again is the same month ── */
const line=(date:string,subject:string,groups:StudentGroup[]=[],syllabus=''):StoredLine=>stored(date,subject,{groups,syllabus});
const nine=[line('06','বাংলা',[],'সুভা'),line('06','গণিত',['science'],'Chapter 1'),line('06','গণিত',['commerce','arts'],'Chapter 2'),line('13','পদার্থবিজ্ঞান'),line('13','হিসাববিজ্ঞান'),line('13','ইতিহাস'),line('20','ইংরেজি ১ম পত্র',['science','commerce']),line('21','ইংরেজি ১ম পত্র',['arts']),line('27','Civics/Eco',['arts'])];
const eight=[stored('06','গণিত',{fullMarks:100,passMarks:33}),stored('07','সাধারণ বিজ্ঞান')];
const filled={c9:{lines:nine},c8:{lines:eight}},whole=places(filled);
const written=(parts:('science'|'commerce'|'arts')[])=>writeExamGrid([whole.filter(row=>row.shift==='morning').flatMap(row=>tablesOf(row,row.split?parts:[],row.lines,plan))],plan);
for(const parts of [['science','commerce','arts'],['science'],[]] as ('science'|'commerce'|'arts')[][]){
  const {grid,frames}=written(parts),again=read(grid,filled);
  assert.deepEqual([again.marks.filter(mark=>mark.kind==='error'),again.changes,again.kept],[[],[],[]],`bringing a month and sending it back changes nothing (${parts})`);
  assert.ok(frames.every(frame=>grid[frame.row][frame.col]==='Diction Coaching Center'&&grid[frame.row+3][frame.col]==='Date'));
}
assert.ok(written(['science']).grid.flat().includes('Class 9 (Morning) BS'),'a department with its own exam gets its table');
assert.ok(written([]).grid.flat().includes('Math 100/33'));
assert.equal(monthOfGrid(written([]).grid),'2027-02');
const fresh:ExamLine={date:'2027-02-06',subject:'গণিত',syllabus:'',fullMarks:30,passMarks:10,groups:[]};
assert.deepEqual(tablesOf(place('c9',9,'morning','Morning'),[],[fresh],plan).map(table=>table.title),['Class 9 (Morning)'],'no departments in the class routine: one table');

const pair=place('c9',9,'morning','Morning',{students:['commerce','arts'],lines:[line('06','বাংলা'),line('13','হিসাববিজ্ঞান'),line('13','ইতিহাস')]});
const two=writeExamGrid([tablesOf(pair,pair.students,pair.lines,plan)],plan).grid;
assert.deepEqual([two.flat().filter(text=>text.startsWith('Class')),planExamSheet(two,[pair],plan,TODAY).changes],[['Class 9 (Morning) BS','Class 9 (Morning) Arts'],[]],'a class without Science students keeps its common exams');

/* ── every mark has words in both languages ── */
assert.deepEqual(Object.keys(bn.examRoutine.sheet.marks),Object.keys(en.examRoutine.sheet.marks));

/* ── both pasted scripts run, against a small stand-in for Google's own objects ── */
for(const [locale,messages] of [['bn',bn],['en',en]] as const){
  const source=examSheetScript({token:'f'.repeat(48),url:'https://example.test/api/exam-sheet',locale,words:messages.examRoutine.sheet.script as ExamSheetWords});
  const class_=sheetScript({token:'f'.repeat(48),url:'https://example.test',locale,words:messages.routine.sheet.script as unknown as SheetWords});
  assert.ok(source.includes(SHEET_TOOLS)&&class_.includes(SHEET_TOOLS));
  type Box={note:string;back:string};
  const held=new Map<string,string>(),sent:{action:string;grid:Grid;month:string}[]=[],toasts:string[]=[],made:string[]=[];
  const tabOf=(label:string,id:number,rows:Grid)=>{
    const boxes=new Map<string,Box>(),box=(key:string)=>boxes.get(key)||boxes.set(key,{note:'',back:key==='1:2'?'#123456':'#ffffff'}).get(key)!;
    const chain=(key:string):Record<string,unknown>=>new Proxy({},{get:(_,verb)=>verb==='getA1Notation'?()=>key:verb==='getDisplayValues'?()=>rows:verb==='getBackground'?()=>box(key).back:verb==='getNotes'?()=>rows.map((row,r)=>row.map((_,c)=>box(`${r+1}:${c+1}`).note))
      :verb==='setBackground'?(back:string)=>{box(key).back=back;return chain(key)}:verb==='setNote'?(note:string)=>{box(key).note=note}:()=>chain(key)});
    const state={label,boxes};
    const tab:Record<string,unknown>=new Proxy({},{get:(_,verb)=>verb==='getSheetId'?()=>id:verb==='setName'?(next:string)=>{state.label=next}:verb==='getRange'?(r:number|string,c?:number)=>chain(c===undefined?String(r):`${r}:${c}`):verb==='getDataRange'?()=>chain('all')
      :verb==='getMaxRows'||verb==='getMaxColumns'?()=>1000:verb==='getRangeList'?(keys:string[])=>{const list={setBackground:(back:string|null)=>{for(const key of keys)box(key).back=back||'#ffffff';return list},clearNote:()=>{for(const key of keys)box(key).note='';return list}};return list}:()=>tab});
    return {tab,state,box};
  };
  const january=tabOf('January',1,[['old','tab']]),february=tabOf('February 2027',2,[['a','b'],['c','y'.repeat(2000)]]);
  let marks=[{row:0,col:1,kind:'error',note:'what'},{row:1,col:0,kind:'clash',note:'two'}],status=200,active=february;
  const Button={OK:'ok'},ui={Button,ButtonSet:{OK_CANCEL:1},prompt:()=>({getSelectedButton:()=>'ok',getResponseText:()=>'2/2027'}),showModalDialog:()=>undefined};
  const google={SpreadsheetApp:{BorderStyle:{},getUi:()=>ui,getActiveSheet:()=>active.tab,getActive:()=>({toast:(text:string)=>toasts.push(text),setActiveSheet:()=>undefined,insertSheet:(label:string)=>{made.push(label);return tabOf(label,3,[]).tab},
      getSheetByName:(label:string)=>[january,february].find(row=>row.state.label===label)?.tab||null})},
    UrlFetchApp:{fetch:(_:string,ask:{payload:string})=>{sent.push(JSON.parse(ask.payload));return {getResponseCode:()=>status,getContentText:()=>JSON.stringify({title:'February 2027',grid:[['x']],frames:[{row:0,col:0,rows:6},{row:0,col:4,rows:6}],marks,errors:1,lines:7,tables:2,url:'https://example.test'})}}},
    HtmlService:{createHtmlOutput:()=>{const box={setWidth:()=>box,setHeight:()=>box};return box}},
    PropertiesService:{getDocumentProperties:()=>({setProperty:(k:string,v:string)=>held.set(k,v),getProperty:(k:string)=>held.get(k)??null})},
    LockService:{getDocumentLock:()=>({tryLock:()=>true,releaseLock:()=>undefined})},Utilities:{getUuid:()=>'u',formatDate:()=>'2027-01-20 10:00:00'}};
  const run=new Function(...Object.keys(google),`${source}\nreturn {changed:changed,checkMonth:checkMonth,sendMonth:sendMonth,fetchMonth:fetchMonth};`)(...Object.values(google)) as Record<'checkMonth'|'sendMonth'|'fetchMonth',()=>void>&{changed:(event:unknown)=>void};
  const edit=(row:typeof january)=>run.changed({range:{getSheet:()=>row.tab}});
  edit(january);edit(february);assert.equal(sent.length,0,'a tab nobody checked is left alone');
  run.checkMonth();
  assert.deepEqual([sent[0].action,sent[0].grid[1][0],sent[0].grid[1][1].length],['check','c',1300],'an endless text still arrives, to be called too long');
  assert.deepEqual([february.box('1:2').back,february.box('2:1').back],['#ffe08a','#f4b6b6']);assert.match(february.box('1:2').note,/what/);assert.match(toasts.at(-1)!,/2/);
  edit(january);assert.equal(sent.length,1);
  marks=[];edit(february);assert.equal(sent.length,2,'from then on every change is checked');
  assert.deepEqual([february.box('1:2').back,february.box('1:2').note,february.box('2:1').back],['#123456','','#ffffff'],'a corrected box gets its own colour back');
  run.sendMonth();assert.equal(sent[2].action,'send');
  run.fetchMonth();assert.deepEqual([sent[3].action,sent[3].month,made],['start','2/2027',['February 2027']]);assert.match(february.state.label,/^February 2027 old 2027-01-20/,'the tab that was there is kept');
  status=422;run.fetchMonth();assert.equal(toasts.at(-1),messages.examRoutine.sheet.script.badMonth);
  status=401;active=january;run.checkMonth();assert.equal(toasts.at(-1),messages.examRoutine.sheet.script.token);
}
console.log('Exam sheet: dates, subjects, departments, every mark, a faithful round trip, and the script.');
