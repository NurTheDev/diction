/**
 * The exam routine of a month as the office's own spreadsheet: read, compared and written. Pure.
 *
 * The office has drawn it the same way for years: a small table for each class and shift with "Class- 9 (Day)BS"
 * above it, and Date, Subject, Syllabus below. Nothing unreadable is skipped in silence: it becomes a mark on
 * its box, and a tab with such a mark cannot be used.
 */
import {asciiDigits} from '@/lib/admin/format';
import {STUDENT_GROUPS,subjectKey,takesSubject,type StudentGroup,type SubjectPlan} from '@/lib/exams/subject-groups';
import {SUBJECT_NAMES} from '@/lib/routine/subject-names';
import {GROUP_LIST,GROUP_WORDS,plainName,type Grid} from '@/lib/routine/sheet-grid';
import type {Department} from '@/lib/routine/centre-plan';
import {USUAL_A_DAY} from './clashes';
import {PAPERS} from './month-plan';

export type {Grid};
/** The marks of an exam nobody wrote marks for, as in the month maker. */
export const USUAL_MARKS={full:30,pass:10};
export interface ExamLine{date:string;subject:string;syllabus:string;fullMarks:number;passMarks:number;groups:StudentGroup[]}
/** A line the website has. `locked`: marks are written or the result is out, so only its syllabus can change. */
export interface StoredLine extends ExamLine{id:string;revision:number;locked:boolean}
/** One shift of a class. `names` are all the ways the class is written, `shiftNames` all the ways the shift is. */
export interface SheetPlace{classId:string;shift:string;names:string[];shiftNames:string[];split:boolean;
  /** Departments with students here, and the dates this class is closed. */
  students:StudentGroup[];holidays:string[];offDays:number[];lines:StoredLine[]}

const text=(value:unknown):string=>asciiDigits(String(value??'')).normalize('NFC').replace(/\s+/g,' ').trim();
const same=(a:readonly string[],b:readonly string[])=>a.length===b.length&&a.every(one=>b.includes(one));

/* ── subjects ── */

/** The short words of the office's own sheet, beside the names `subjectKey` already knows. */
const SHORT:Record<string,string>={gs:'science',hm:'higher_math',be:'business'};
const WRITTEN:Record<string,string>={science:'GS',higher_math:'HM',business:'BE',bgs:'BGS',math:'Math',finance:'Finance'};
// i18n-scan-allow-start: how a paper is written
const PAPER=new RegExp('(?:^|[\\s(])(?:(1|2)(?:st|nd|ম|য়)?|(first|প্রথম)|(second|দ্বিতীয়))(?:\\s*(?:paper|part|পত্র))?[\\s)]*$'.normalize('NFC'),'i');
// i18n-scan-allow-end
export interface SheetSubjectName{/** The same for "GS" and its full name, another for each paper. */id:string;name:string;known:boolean}
/** What a typed subject is called on the website. A name it does not know stays as it was typed. */
export function subjectOf(typed:string,plan:SubjectPlan):SheetSubjectName{
  const word=text(typed),found=PAPER.exec(word),paper=!found?0:found[1]?Number(found[1]):found[2]?1:2;
  const bare=(found?word.slice(0,found.index):word).trim(),key=SHORT[plainName(bare)]||subjectKey(bare);
  const name=[...Object.values(plan).flat(),...SUBJECT_NAMES.map(row=>row.bn)].find(one=>subjectKey(one)===key);
  return name?{id:`${key}#${paper||''}`,name:paper?`${name} ${PAPERS[paper-1]}`:name,known:true}:{id:plainName(word),name:word,known:false};
}
/** The short English word the office writes; the website's own word when it has none. */
export function shortSubject(name:string,plan:SubjectPlan):string{
  const {id,known}=subjectOf(name,plan);
  if(!known)return name;
  const [key,paper]=id.split('#'),word=WRITTEN[key]||SUBJECT_NAMES.find(row=>subjectKey(row.en)===key)?.en||name;
  return paper&&word!==name?`${word} ${paper==='1'?'1st':'2nd'}`:word;
}

/* ── dates ── */

/** 6/10/2026, 06.10.26 and ৬-১০-২০২৬, always the day first. '' when it is no date. */
export function readDate(value:string):string{
  const found=/^(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})$/.exec(text(value).replace(/\s/g,''));
  if(!found)return '';
  const [,day,month,year]=found,iso=`${year.length===2?`20${year}`:year}-${month.padStart(2,'0')}-${day.padStart(2,'0')}`,parsed=new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(+parsed)&&parsed.toISOString().slice(0,10)===iso?iso:'';
}
const writeDate=(iso:string)=>iso.split('-').reverse().join('/');

/* ── reading ── */

export type ExamMarkCode='empty'|'title'|'titleTwice'|'noDates'|'oldMonth'|'date'|'noDate'|'otherMonth'|'noSubject'|'marks'|'twice'|'long'
  |'unknown'|'locked'|'past'|'holiday'|'offDay'|'manyADay'|'noTable';
/** An `error` stops the tab; a `clash` is only a warning, as in the class routine. */
export interface ExamMark{row:number;col:number;kind:'error'|'clash';code:ExamMarkCode;params:Record<string,string>}
interface Cell{row:number;col:number}
interface ReadLine extends Cell{date:string;subject:SheetSubjectName;syllabus:string;marks:{full:number;pass:number}|null}
interface ReadTable extends Cell{title:string;lines:ReadLine[];dated:boolean}

// i18n-scan-allow-start: the words above a table
const DATE=new Set(['date','তারিখ'].map(plainName)),SUBJECT=new Set(['subject','বিষয়'].map(plainName));
const RANGE=/(\d+)\s*(-|–|&|,|ও)\s*(\d+)/;
// i18n-scan-allow-end
const MARKS=/\(?\s*(\d{1,5})\s*\/\s*(\d{1,5})\s*\)?\s*$/;

/** Every table of the tab, with the boxes that cannot be read. */
function readTables(grid:Grid,plan:SubjectPlan,mark:(at:Cell,code:ExamMarkCode,params?:Record<string,string>)=>void):ReadTable[]{
  const at=(row:number,col:number)=>text(grid[row]?.[col]),tables:ReadTable[]=[];
  const head=(row:number,col:number)=>DATE.has(plainName(at(row,col)))&&SUBJECT.has(plainName(at(row,col+1)));
  for(let top=0;top<grid.length;top++)for(let col=0;col<grid[top].length;col++){
    if(!head(top,col))continue;
    const rows:{row:number;date:string;subject:string;syllabus:string}[]=[];
    for(let row=top+1;row<grid.length&&!head(row,col);row++){
      const date=at(row,col),subject=at(row,col+1),syllabus=String(grid[row]?.[col+2]??'').normalize('NFC').trim();
      // A line of text on its own is a note, or the heading of the next table.
      if(subject||syllabus||readDate(date)||/^[\d\s./-]+$/.test(date))rows.push({row,date,subject,syllabus});
    }
    const table:ReadTable={row:Math.max(0,top-1),col,title:at(top-1,col),lines:[],dated:rows.some(row=>row.date)};
    tables.push(table);
    // Made from the template and not filled in yet.
    if(!table.dated)continue;
    for(const {row,date,subject,syllabus} of rows){
      const iso=readDate(date);
      if(!iso){mark({row,col},date?'date':'noDate',{text:date||subject||syllabus});continue}
      if(!subject){mark({row,col:col+1},'noSubject');continue}
      const marks=MARKS.exec(subject),name=(marks?subject.slice(0,marks.index):subject).trim(),[full,pass]=marks?[Number(marks[1]),Number(marks[2])]:[0,0];
      if(!name){mark({row,col:col+1},'noSubject');continue}
      if(marks&&(full<1||full>10000||pass>full)){mark({row,col:col+1},'marks',{text:marks[0].trim()});continue}
      const known=subjectOf(name,plan);
      if(known.name.length>100||syllabus.length>1200){mark({row,col:col+(syllabus.length>1200?2:1)},'long');continue}
      table.lines.push({row,col,date:iso,subject:known,syllabus,marks:marks?{full,pass}:null});
    }
  }
  return tables;
}
const mostOf=(values:string[]):string=>[...values.reduce((map,value)=>map.set(value,(map.get(value)||0)+1),new Map<string,number>())].sort((a,b)=>b[1]-a[1]||b[0].localeCompare(a[0]))[0]?.[0]||'';
/** The month most dates of the tab are in, or '' for a tab without one date. */
export const monthOfGrid=(grid:Grid):string=>mostOf(grid.flat().map(readDate).filter(Boolean).map(date=>date.slice(0,7)));

interface Target{place:SheetPlace;part:Department;/** The heading names no shift, so the table is for every shift. */wide:boolean}
/** Every way a heading may be written, and what it stands for. */
function titleBook(places:readonly SheetPlace[]):(title:string)=>Target[]|null{
  const book=new Map<string,Target[]>(),shiftsOf=(id:string)=>places.filter(place=>place.classId===id).length;
  for(const place of places)for(const part of place.split?GROUP_LIST:['' as Department]){
    const wide=shiftsOf(place.classId)>1;
    for(const [shift,isWide] of [...place.shiftNames.map(name=>[name,false] as const),['',wide] as const])for(const name of place.names)for(const suffix of GROUP_WORDS[part])
      for(const order of [[name,shift,suffix],[name,suffix,shift]]){
        const key=plainName(order.join(' ')),had=book.get(key)||[];
        if(!had.some(one=>one.place===place&&one.part===part))book.set(key,[...had,{place,part,wide:isWide}]);
      }
  }
  return title=>{
    const range=RANGE.exec(title),from=Number(range?.[1]),to=Number(range?.[3]);
    const titles=!range||to<=from||to-from>6?[title]:(range[2]==='-'||range[2]==='–'?Array.from({length:to-from+1},(_,step)=>from+step):[from,to]).map(grade=>title.replace(RANGE,String(grade)));
    const found=titles.map(one=>book.get(plainName(one))||[]);
    // One heading may mean all shifts of one class, never two classes.
    return found.some(list=>!list.length||new Set(list.map(one=>`${one.place.classId}|${one.part}`)).size>1||list.length>1&&!list.every(one=>one.wide))?null:found.flat();
  };
}

/* ── what would change ── */

export interface LineEdit{id:string;revision:number;before:ExamLine;after:ExamLine}
export interface PlaceChange{classId:string;shift:string;added:ExamLine[];edited:LineEdit[];removed:{id:string;revision:number;line:ExamLine}[]}
export interface ExamSheetPlan{month:string;marks:ExamMark[];changes:PlaceChange[];
  /** Exams the tab does not have but that stay, because marks are written. */
  kept:{classId:string;shift:string;line:ExamLine}[];tables:number;lines:number;noSyllabus:number}

/** A line of one place, with the boxes it was read from. */
interface Wanted{date:string;subject:SheetSubjectName;syllabus:string;marks:ReadLine['marks'];parts:Set<StudentGroup>;/** Read from the table without a department. */plain:boolean;cells:Cell[]}

/** What departments without a table have now. The tab says nothing about them, so it stays. */
function staying(place:SheetPlace,tabled:ReadonlySet<Department>,plan:SubjectPlan):{line:StoredLine;parts:StudentGroup[]}[]{
  // "Class 9" without a word speaks for every department that has no table of its own.
  if(!place.split||tabled.has(''))return [];
  const rows=place.lines.map(line=>({line,parts:STUDENT_GROUPS.filter(group=>takesSubject(plan,{group})(line.subject,line.groups))}));
  const own=(group:StudentGroup)=>!tabled.has(group)&&(!place.students.length||place.students.includes(group)||rows.some(row=>row.parts.includes(group)&&!row.parts.some(part=>tabled.has(part))));
  return rows.map(({line,parts})=>({line,parts:parts.filter(own)})).filter(row=>row.parts.length);
}
/** The lines of one class and shift from its tables: one line where the departments agree, one each where they do not. */
function linesOf(tables:{part:Department;lines:ReadLine[]}[],place:SheetPlace,plan:SubjectPlan):{line:Wanted;groups:StudentGroup[]}[]{
  const own=tables.map(table=>table.part).filter(Boolean) as StudentGroup[],split=place.split&&own.length>0;
  const rest=STUDENT_GROUPS.filter(group=>!own.includes(group)),takes=new Map(STUDENT_GROUPS.map(group=>[group,takesSubject(plan,{group})]));
  // "Class 9" beside "Class 9 BS" is the Science table; a department without a table goes along with it.
  const plain=!rest.length?[...STUDENT_GROUPS]:rest.includes('science')?['science' as const]:rest;
  const surely=new Set<StudentGroup>([...own,...(tables.some(table=>!table.part)?plain:[])]),along=tables.some(table=>!table.part)?rest.filter(group=>!surely.has(group)):[];
  const wanted:Wanted[]=[];
  for(const {part,lines} of tables)for(const line of lines){
    const sitting=plain.filter(group=>takes.get(group)!(line.subject.name)),parts=part?[part]:sitting.length?sitting:plain;
    const marks=JSON.stringify(line.marks),had=wanted.find(one=>one.date===line.date&&one.subject.id===line.subject.id&&JSON.stringify(one.marks)===marks
      &&(!one.syllabus||!line.syllabus||plainName(one.syllabus)===plainName(line.syllabus)));
    if(had){parts.forEach(group=>had.parts.add(group));had.plain||=!part;had.syllabus||=line.syllabus;had.cells.push({row:line.row,col:line.col})}
    else wanted.push({date:line.date,subject:line.subject,syllabus:line.syllabus,marks:line.marks,parts:new Set(parts),plain:!part,cells:[{row:line.row,col:line.col}]});
  }
  for(const {line:{date,subject:name,syllabus,fullMarks:full,passMarks:pass},parts} of staying(place,new Set(tables.map(table=>table.part)),plan)){
    const subject={...subjectOf(name,plan),name},had=wanted.find(one=>one.date===date&&one.subject.id===subject.id&&(!one.marks||one.marks.full===full&&one.marks.pass===pass)
      &&(!one.syllabus||!syllabus||plainName(one.syllabus)===plainName(syllabus)));
    if(had){parts.forEach(group=>had.parts.add(group));had.syllabus||=syllabus;had.marks||={full,pass}}
    else wanted.push({date,subject,syllabus,marks:{full,pass},parts:new Set(parts),plain:false,cells:[]});
  }
  return wanted.map(line=>{
    // With only BS or Arts tables the others were not asked for, so the exam must say whose it is.
    const should=(tables.some(table=>!table.part)?[...surely]:[...STUDENT_GROUPS]).filter(group=>takes.get(group)!(line.subject.name)),sits=[...line.parts];
    const byList=!split||same(sits,should)&&(line.subject.known||surely.size===STUDENT_GROUPS.length);
    const follow=!line.plain?[]:along.filter(group=>takes.get(group)!(line.subject.name));
    return {line,groups:byList?[]:STUDENT_GROUPS.filter(group=>sits.includes(group)||follow.includes(group))};
  });
}

/** Read the tab beside the exam routine of its month. A class or shift without a table stays as it is. */
export function planExamSheet(grid:Grid,places:readonly SheetPlace[],plan:SubjectPlan,today:string):ExamSheetPlan{
  const marks:ExamMark[]=[],month=monthOfGrid(grid);
  const put=(kind:ExamMark['kind'])=>(at:Cell,code:ExamMarkCode,params:Record<string,string>={})=>{
    if(!marks.some(one=>one.row===at.row&&one.col===at.col&&one.code===code))marks.push({row:at.row,col:at.col,kind,code,params})};
  const error=put('error'),warn=put('clash'),tables=readTables(grid,plan,error),dated=tables.filter(table=>table.dated);
  const empty={month,marks,changes:[],kept:[],tables:0,lines:0,noSyllabus:0};
  if(!month){error({row:0,col:0},'empty');return empty}
  if(month<today.slice(0,7)){error(dated[0]||{row:0,col:0},'oldMonth',{month:writeDate(month)});return empty}

  const find=titleBook(places),here=new Map<SheetPlace,Map<Department,{table:ReadTable;wide:boolean}>>();
  for(const table of tables){
    const targets=find(table.title);
    if(!targets){if(table.dated)error(table,'title',{title:table.title});continue}
    if(!table.dated){warn(table,'noDates');continue}
    const twice=new Set<string>();
    for(const line of table.lines){
      if(line.date.slice(0,7)!==month)error(line,'otherMonth',{date:writeDate(line.date),month:writeDate(month)});
      const key=`${line.date}|${line.subject.id}`;
      if(twice.has(key))error({row:line.row,col:line.col+1},'twice',{subject:line.subject.name});
      twice.add(key);
      if(!line.subject.known)warn({row:line.row,col:line.col+1},'unknown',{text:line.subject.name});
    }
    for(const {place,part,wide} of targets){
      const parts=here.get(place)||new Map<Department,{table:ReadTable;wide:boolean}>(),had=parts.get(part);here.set(place,parts);
      // "Class 9 (Morning) Arts" says more than "Class 9-10 Arts".
      if(had&&had.wide===wide)error(table,'titleTwice',{title:table.title});
      else if(!had||had.wide)parts.set(part,{table,wide});
    }
  }

  const changes:PlaceChange[]=[],kept:ExamSheetPlan['kept']=[];let count=0,noSyllabus=0;
  for(const [place,parts] of here){
    const mine=[...parts].map(([part,{table}])=>({part,lines:table.lines}));
    const wanted=linesOf(mine,place,plan),first=[...parts.values()][0].table;
    if(place.split&&!parts.has(''))for(const group of place.students)if(!parts.has(group))warn(first,'noTable',{group});
    const left=[...place.lines],change:PlaceChange={classId:place.classId,shift:place.shift,added:[],edited:[],removed:[]};
    const idOf=new Map(left.map(line=>[line,subjectOf(line.subject,plan).id])),taken=new Map<typeof wanted[number],StoredLine>();
    const pair=(fits:(line:StoredLine,want:typeof wanted[number])=>boolean)=>{for(const want of wanted){
      if(taken.has(want))continue;
      const at=left.findIndex(line=>idOf.get(line)===want.line.subject.id&&fits(line,want));
      if(at>=0)taken.set(want,left.splice(at,1)[0]);
    }};
    // The very same exam, then the same day, then the same subject on another day; an exam with marks never moves.
    pair((line,want)=>line.date===want.line.date&&same(line.groups,want.groups));
    pair((line,want)=>line.date===want.line.date);
    pair((line,want)=>!line.locked&&same(line.groups,want.groups));
    pair(line=>!line.locked);
    const byDate=new Map<string,typeof wanted>();
    for(const want of wanted){
      const {line}=want,[cell]=line.cells,old=taken.get(want);
      // Other departments on paper, but the same exam for everybody who is here: then it is no change.
      const alike=!!old&&STUDENT_GROUPS.every(group=>!parts.has('')&&!parts.has(group)&&!place.students.includes(group)||takesSubject(plan,{group})(line.subject.name,old.groups)===takesSubject(plan,{group})(line.subject.name,want.groups));
      const groups=alike?old.groups:want.groups;
      if(cell){count++;if(!line.syllabus&&!old?.syllabus)noSyllabus++}
      byDate.set(line.date,[...(byDate.get(line.date)||[]),want]);
      // What the sheet leaves empty stays as the website has it: a syllabus written there, other full marks.
      const after:ExamLine={date:line.date,subject:old?.subject||line.subject.name,syllabus:line.syllabus||old?.syllabus||'',
        fullMarks:line.marks?.full??old?.fullMarks??USUAL_MARKS.full,passMarks:line.marks?.pass??old?.passMarks??USUAL_MARKS.pass,groups};
      if(!old){change.added.push(after);if(cell&&line.date<today&&line.date.slice(0,7)===month)warn(cell,'past');continue}
      const {id,revision,locked,...before}=old;
      const moved=before.date!==after.date||before.fullMarks!==after.fullMarks||before.passMarks!==after.passMarks||!same(before.groups,groups);
      if(moved&&locked){if(cell)warn({row:cell.row,col:cell.col+1},'locked');Object.assign(after,{...before,syllabus:after.syllabus})}
      if(moved&&!locked||before.syllabus.replace(/\s+/g,' ').trim()!==after.syllabus.replace(/\s+/g,' ').trim())change.edited.push({id,revision,before,after});
    }
    for(const {id,revision,locked,...line} of left)if(locked)kept.push({classId:place.classId,shift:place.shift,line});else change.removed.push({id,revision,line});
    for(const [date,day] of byDate){
      const code=place.holidays.includes(date)?'holiday':place.offDays.includes(new Date(`${date}T00:00:00Z`).getUTCDay())?'offDay':null;
      if(code)for(const {line} of day)line.cells.forEach(cell=>warn(cell,code));
      const sits=place.split?Math.max(...STUDENT_GROUPS.map(group=>day.filter(({line,groups})=>takesSubject(plan,{group})(line.subject.name,groups)).length)):day.length;
      if(sits>USUAL_A_DAY)for(const {line} of day)line.cells.forEach(cell=>warn(cell,'manyADay',{count:String(sits)}));
    }
    if(change.added.length+change.edited.length+change.removed.length)changes.push(change);
  }
  return {month,marks,changes,kept,tables:dated.length,lines:count,noSyllabus};
}

/* ── writing ── */

export interface TableFrame{row:number;col:number;rows:number}
const HEADS=['Diction Coaching Center','Monthly Exam Routine'] as const,PART_WORD:Record<Department,string>={'':'',science:'Science',commerce:'BS',arts:'Arts'};
/** The tables one class and shift needs, in the office's own way: Science without a word, then BS, then Arts. */
export function tablesOf(place:SheetPlace,parts:readonly Department[],lines:readonly ExamLine[],plan:SubjectPlan):{title:string;lines:ExamLine[]}[]{
  const [name]=place.names,[shift='']=place.shiftNames,sits=(group:StudentGroup,line:ExamLine)=>takesSubject(plan,{group})(line.subject,line.groups);
  const groups=new Set(parts.filter(Boolean) as StudentGroup[]);
  // A line no table would show brings its own department along.
  if(place.split)for(const line of lines)if((groups.size||line.groups.length)&&![...groups].some(group=>sits(group,line)))STUDENT_GROUPS.filter(group=>sits(group,line)).slice(0,1).forEach(group=>groups.add(group));
  const own=STUDENT_GROUPS.filter(group=>groups.has(group)),heading=(part:Department)=>`${name}${shift&&` (${shift})`}${part&&` ${PART_WORD[part]}`}`;
  if(!place.split||own.length<2&&!lines.some(line=>line.groups.length))return [{title:heading(''),lines:[...lines]}];
  return own.map(group=>({title:heading(group==='science'?'':group),lines:lines.filter(line=>sits(group,line))}));
}
/** A whole tab: the tables of one shift beside each other, and where each stands, so it can be drawn. */
export function writeExamGrid(bands:{title:string;lines:ExamLine[]}[][],plan:SubjectPlan):{grid:Grid;frames:TableFrame[]}{
  const grid:Grid=[],frames:TableFrame[]=[];
  for(const band of bands.filter(list=>list.length)){
    // Two empty rows at the end of every table, for an exam more.
    const top=grid.length,rows=Math.max(...band.map(table=>table.lines.length),6)+2;
    for(let row=0;row<rows+5;row++)grid.push(Array<string>(band.length*4-1).fill(''));
    band.forEach(({title,lines},index)=>{
      const col=index*4,put=(row:number,at:number,value:string)=>{grid[top+row][col+at]=value};
      put(0,0,HEADS[0]);put(1,0,HEADS[1]);put(2,0,title);['Date','Subject','Syllabus'].forEach((word,at)=>put(3,at,word));
      [...lines].sort((a,b)=>a.date.localeCompare(b.date)).forEach((line,at)=>{
        put(4+at,0,writeDate(line.date));put(4+at,2,line.syllabus);
        put(4+at,1,shortSubject(line.subject,plan)+(line.fullMarks===USUAL_MARKS.full&&line.passMarks===USUAL_MARKS.pass?'':` ${line.fullMarks}/${line.passMarks}`));
      });
      frames.push({row:top,col,rows:rows+4});
    });
  }
  const width=Math.max(1,...grid.map(line=>line.length));
  return {grid:grid.map(line=>[...line,...Array<string>(width-line.length).fill('')]),frames};
}
