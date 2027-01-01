/**
 * The weekly routine as a spreadsheet: how a tab is written, and how it is read back. Pure.
 *
 * One table for each class, shift and department, side by side, the way the office always drew it: the days
 * down the side, the times along the top, and "Math (Z.M)" in a box. A box may carry its own time,
 * "Math (Z.M) 9:30", and its own room, "Math (Z.M) #1201". Nothing unreadable is ever skipped in silence:
 * it becomes a mark on its box, and a sheet with such a mark cannot be used.
 */
import {asciiDigits} from '@/lib/admin/format';
import {STUDENT_GROUPS,subjectKey} from '@/lib/exams/subject-groups';
import {clashesFor,roomKey,type RoutineSlot} from './conflicts';
import {clockMinutes,clockOfMinutes,weekdayName} from './time';
import {WEEK_ORDER,type Department} from './centre-plan';

export type Grid=string[][];
export interface SheetTeacher{id:string;name:string;short:string}
export interface SheetSubject{bn:string;en:string;short:string}
export interface SheetNames{teachers:SheetTeacher[];subjects:SheetSubject[]}
export interface SheetLesson{start:string;end:string;subjectBn:string;subjectEn:string;teacher:string;room:string;group:string}
export type SheetDayType='class'|'off'|'exam';
export interface StoredDay{classId:string;shift:string;weekday:number;dayType:SheetDayType;lessons:SheetLesson[]}
/** One table of the sheet: `titles` are all the ways its heading may be written, the first is the one we write. */
export interface SheetTable{classId:string;shift:string;group:Department;titles:string[];room:string;slots:{start:string;end:string}[];
  days:{type:SheetDayType;lessons:SheetLesson[]}[]}

/** "Z.M", "ZM" and "z m" are one name. */
export const plainName=(value:string):string=>asciiDigits(String(value||'')).normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,'');
const text=(value:unknown):string=>asciiDigits(String(value??'')).replace(/\s+/g,' ').trim();

/* ── times ── */

const TIME=String.raw`(\d{1,2})[:.](\d{2})\s*([ap]\.?m\.?)?`;
const RANGE=new RegExp(String.raw`\(?\s*${TIME}(?:\s*[-–—]\s*${TIME})?\s*\)?`,'i');
/** Minutes after midnight. Without am or pm, 1 to 6 o'clock is the afternoon: no class starts at night. */
function minutesOf(hour:string,minute:string,half?:string):number{
  const h=Number(hour),m=Number(minute);
  if(h>23||m>59)return NaN;
  if(half)return h<1||h>12?NaN:(h%12+(/^p/i.test(half)?12:0))*60+m;
  return (h>=1&&h<=6?h+12:h)*60+m;
}
/** The time in a piece of text, and the text without it. `end` is '' when only a start is written. */
export function readTime(value:string):{start:string;end:string;rest:string}|null{
  const found=RANGE.exec(value);
  if(!found)return null;
  const [all,h1,m1,half1,h2,m2,half2]=found;
  let start=minutesOf(h1,m1,half1),end=h2?minutesOf(h2,m2,half2):NaN;
  if(h2&&!half1&&half2){const same=minutesOf(h1,m1,half2);if(same<end)start=same}
  if(h2&&!half2&&end<=start&&end+720<1440)end+=720;
  // Longer than six hours is a slip of the hand, not a class.
  if(!Number.isFinite(start)||h2&&!(end>start&&end-start<=360))return null;
  return {start:clockOfMinutes(start),end:h2?clockOfMinutes(end):'',rest:value.replace(all,' ')};
}
/** A time as the sheet shows it: 9:20, 3:30, and "7:00 pm" where the short form would be read wrongly. */
export function writeTime(clock:string):string{
  const at=clockMinutes(clock),hour=Math.floor(at/60),word=`${hour%12||12}:${String(at%60).padStart(2,'0')}`;
  return hour>=7&&hour<=18?word:`${word} ${hour<12?'am':'pm'}`;
}
const writeRange=(slot:{start:string;end:string})=>`${writeTime(slot.start)}-${writeTime(slot.end)}`;

/* ── names ── */

/** Short names for the teachers: the initials, or more of the name when two people share them. */
export function shortNames(people:readonly {id:string;name:string}[],kept:ReadonlyMap<string,string>=new Map()):SheetTeacher[]{
  const taken=new Set([...kept.values()].map(plainName));
  return people.map(({id,name})=>{
    const own=kept.get(id);
    if(own)return {id,name,short:own};
    const words=name.trim().split(/[\s.]+/).filter(Boolean),latin=/^[A-Za-z]/.test(words[0]||'');
    const tries=[latin&&words.length>1?words.map(word=>word[0].toUpperCase()).join('.'):words[0]||name,words.slice(0,2).join(' '),name,...Array.from({length:50},(_,index)=>`${name} ${index+2}`)];
    const short=tries.find(word=>plainName(word)&&!taken.has(plainName(word)))||name;
    taken.add(plainName(short));
    return {id,name,short};
  });
}
/** "Bangla 2nd Paper" must not become plain Bangla, so a near name counts only when no paper is named. */
// i18n-scan-allow-start: how a paper is written
const whole=(value:string)=>!/\d|paper|part|পত্র/i.test(asciiDigits(value));
// i18n-scan-allow-end
export function findSubject(value:string,subjects:readonly SheetSubject[]):SheetSubject|undefined{
  const word=plainName(value);
  return word?subjects.find(row=>plainName(row.short)===word)||subjects.find(row=>plainName(row.bn)===word||plainName(row.en)===word)
    ||(whole(value)?subjects.find(row=>whole(row.bn)&&subjectKey(row.bn)===subjectKey(value)):undefined):undefined;
}

/* ── writing ── */

const sameSlot=(a:{start:string;end:string},b:{start:string;end:string})=>a.start===b.start&&a.end===b.end;
/** The times along the top: the ones most days use, and at least those the class usually has. */
export function slotsOf(days:SheetTable['days'],usual:{start:string;end:string}[]):{start:string;end:string}[]{
  const count=Math.max(usual.length,...days.map(day=>day.lessons.length+(day.type==='exam'&&day.lessons.length?1:0)));
  return Array.from({length:count},(_,index)=>{
    const seen=new Map<string,number>();
    for(const day of days){const lesson=day.lessons[index];if(lesson)seen.set(`${lesson.start}-${lesson.end}`,(seen.get(`${lesson.start}-${lesson.end}`)||0)+1)}
    const best=[...seen].sort((a,b)=>b[1]-a[1])[0]?.[0].split('-');
    return best?{start:best[0],end:best[1]}:usual[index]||null;
  }).map((slot,index,all)=>slot||{start:all[index-1]?.end||'09:00',end:clockOfMinutes(clockMinutes(all[index-1]?.end||'09:00')+50)});
}
function boxOf(lesson:SheetLesson,slot:{start:string;end:string},room:string,names:SheetNames):string{
  const teacher=names.teachers.find(row=>row.id===lesson.teacher)?.short||'';
  const subject=names.subjects.find(row=>row.bn===lesson.subjectBn)?.short||findSubject(lesson.subjectBn,names.subjects)?.short||lesson.subjectBn;
  const length=clockMinutes(lesson.end)-clockMinutes(lesson.start),usual=clockMinutes(slot.end)-clockMinutes(slot.start);
  return [subject,teacher&&`(${teacher})`,!sameSlot(lesson,slot)&&(lesson.start!==slot.start&&length===usual?writeTime(lesson.start):writeRange(lesson)),
    roomKey(lesson.room)!==roomKey(room)&&`#${lesson.room||'-'}`].filter(Boolean).join(' ');
}
export interface SheetFrame{row:number;col:number;cols:number}
/** The whole tab: a band of tables for each shift, and where every table stands, so it can be drawn. */
export function writeGrid(bands:SheetTable[][],names:SheetNames):{grid:Grid;frames:SheetFrame[]}{
  const grid:Grid=[],frames:SheetFrame[]=[];
  for(const band of bands.filter(list=>list.length)){
    const top=grid.length;let left=0;
    for(let row=0;row<11;row++)grid.push([]);
    const put=(row:number,col:number,value:string)=>{const line=grid[top+row];while(line.length<col)line.push('');line[col]=value};
    for(const table of band){
      put(0,left,table.titles[0]);put(1,left,'Room');put(1,left+1,table.room);put(2,left,'Day');
      table.slots.forEach((slot,index)=>put(2,left+1+index,writeRange(slot)));
      WEEK_ORDER.forEach((weekday,index)=>{
        const day=table.days[weekday],boxes:string[]=table.slots.map(()=>'');
        put(3+index,left,weekdayName(weekday,'en'));
        const rest=day.lessons.filter(lesson=>{const at=table.slots.findIndex((slot,slotAt)=>sameSlot(slot,lesson)&&!boxes[slotAt]);if(at>=0)boxes[at]=boxOf(lesson,table.slots[at],table.room,names);return at<0});
        for(const lesson of rest){const at=boxes.indexOf('');boxes[at]=boxOf(lesson,table.slots[at],table.room,names)}
        if(day.type==='exam')boxes.forEach((box,at)=>{if(!box)boxes[at]='Exam'});
        boxes.forEach((box,at)=>put(3+index,left+1+at,box));
      });
      frames.push({row:top,col:left,cols:table.slots.length+1});
      left+=table.slots.length+2;
    }
  }
  const width=Math.max(1,...grid.map(line=>line.length));
  return {grid:grid.map(line=>[...line,...Array<string>(width-line.length).fill('')]),frames};
}

/* ── reading ── */

export type MarkCode='title'|'titleTwice'|'time'|'noTime'|'dayTwice'|'box'|'subject'|'teacher'|'teacherTwice'|'teacherNew'|'overlap'|'clashTeacher'|'clashRoom';
/** Something to look at in one box. An `error` stops the sheet; a clash is a warning, as everywhere in the routine. */
export interface SheetMark{row:number;col:number;kind:'error'|'clash';code:MarkCode;params:Record<string,string>}
interface ReadLesson extends Omit<SheetLesson,'group'>{row:number;col:number;teacherName:string}
interface ReadTable{table:Pick<SheetTable,'classId'|'shift'|'group'>;title:string;days:Map<number,{exam:boolean;lessons:ReadLesson[]}>}

const DAY_WORDS=new Map(([['en','long'],['en','short'],['bn','long'],['bn','short']] as const)
  .flatMap(([language,style])=>Array.from({length:7},(_,day)=>[plainName(weekdayName(day,language,style)),day] as const)));
// i18n-scan-allow-start: words a person may type into the sheet
const HEAD=new Set(['day','দিন','বার'].map(plainName)),ROOM=new Set(['room','রুম','কক্ষ'].map(plainName));
const EXAM=new Set(['exam','পরীক্ষা'].map(plainName)),OFF=new Set(['off','x','ছুটি','বন্ধ'].map(plainName));
const ROOM_IN_TITLE=/\(?\s*(?:room|রুম)\s*[-–:]?\s*([^()]*)\)?/i;
// i18n-scan-allow-end

export function readGrid(grid:Grid,tables:readonly Pick<SheetTable,'classId'|'shift'|'group'|'titles'>[],names:SheetNames):{tables:ReadTable[];marks:SheetMark[]}{
  const at=(row:number,col:number)=>text(grid[row]?.[col]),marks:SheetMark[]=[],found:ReadTable[]=[];
  const mark=(row:number,col:number,code:MarkCode,params:Record<string,string>={})=>marks.push({row,col,kind:'error',code,params});
  const byTitle=new Map<string,Set<string>>(),byKey=new Map(tables.map(table=>[`${table.classId}|${table.shift}|${table.group}`,table]));
  for(const [key,table] of byKey)for(const title of table.titles)byTitle.set(plainName(title),(byTitle.get(plainName(title))||new Set()).add(key));
  const seen=new Set<string>();

  for(let head=0;head<grid.length;head++)for(let left=0;left<grid[head].length;left++){
    if(!HEAD.has(plainName(at(head,left)))||!DAY_WORDS.has(plainName(at(head+1,left))))continue;
    const roomRow=ROOM.has(plainName(at(head-1,left))),titleRow=head-(roomRow?2:1),raw=at(titleRow,left);
    const inTitle=ROOM_IN_TITLE.exec(raw),title=raw.replace(ROOM_IN_TITLE,' ').trim();
    const room=(roomRow&&at(head-1,left+1)||inTitle?.[1]||'').trim();
    const keys=byTitle.get(plainName(title));
    if(!title||!keys||keys.size>1){mark(Math.max(0,titleRow),left,keys?'titleTwice':'title',{title});continue}
    const [key]=keys;
    if(seen.has(key)){mark(titleRow,left,'titleTwice',{title});continue}
    seen.add(key);

    let right=left+1;
    const slots=new Map<number,{start:string;end:string}>();
    for(;right<grid[head].length&&!HEAD.has(plainName(at(head,right)));right++){
      const word=at(head,right);
      if(!word)continue;
      const time=readTime(word);
      if(time?.end&&!plainName(time.rest))slots.set(right,time);else mark(head,right,'time',{text:word});
    }
    const days:ReadTable['days']=new Map();
    for(let row=head+1;DAY_WORDS.has(plainName(at(row,left)));row++){
      const weekday=DAY_WORDS.get(plainName(at(row,left)))!;
      if(days.has(weekday)){mark(row,left,'dayTwice',{day:at(row,left)});continue}
      const day={exam:false,lessons:[] as ReadLesson[]};days.set(weekday,day);
      for(let col=left+1;col<right;col++){
        const box=at(row,col),word=plainName(box);
        if(!word||OFF.has(word))continue;
        if(EXAM.has(word)){day.exam=true;continue}
        const slot=slots.get(col);
        if(!slot){if(!at(head,col))mark(row,col,'noTime',{text:box});continue}
        const lesson=readBox(box,slot,room,names);
        if('code' in lesson){mark(row,col,lesson.code,lesson.params);if(!lesson.lesson)continue}
        const read='code' in lesson?lesson.lesson!:lesson;
        const other=day.lessons.find(one=>one.start<read.end&&read.start<one.end);
        if(other)mark(row,col,'overlap',{text:at(other.row,other.col)});
        day.lessons.push({...read,row,col});
      }
      day.lessons.sort((a,b)=>a.start.localeCompare(b.start));
    }
    const {classId,shift,group}=byKey.get(key)!;
    found.push({table:{classId,shift,group},title,days});
  }
  return {tables:found,marks};
}
type Read=Omit<ReadLesson,'row'|'col'>;
function readBox(box:string,slot:{start:string;end:string},tableRoom:string,names:SheetNames):Read|{code:MarkCode;params:Record<string,string>;lesson?:Read}{
  let rest=box,room=tableRoom;
  const own=/#\s*(.+)$/.exec(rest);
  if(own){room=own[1].trim()==='-'?'':own[1].trim();rest=rest.slice(0,own.index)}
  const time=readTime(rest);
  let {start,end}=slot;
  if(time){
    rest=time.rest;start=time.start;
    end=time.end||clockOfMinutes(clockMinutes(time.start)+clockMinutes(slot.end)-clockMinutes(slot.start));
  }
  const who=/\(([^()]*)\)/.exec(rest)?.[1].trim()||'';
  const typed=rest.replace(/\([^()]*\)/,' ').replace(/\s+/g,' ').trim();
  if(!plainName(typed)||/[()]/.test(typed))return {code:'box',params:{text:box}};
  const subject=findSubject(typed,names.subjects);
  if(!subject)return {code:'subject',params:{text:typed}};
  const lesson:Read={start,end,subjectBn:subject.bn,subjectEn:subject.en,teacher:'',teacherName:'',room:room.slice(0,80)};
  if(!who)return lesson;
  const word=plainName(who),short=names.teachers.filter(row=>plainName(row.short)===word),people=short.length?short:names.teachers.filter(row=>plainName(row.name)===word);
  if(!people.length)return {code:'teacher',params:{text:who},lesson};
  if(people.length>1)return {code:'teacherTwice',params:{text:who},lesson};
  const [person]=people,full={...lesson,teacher:person.id||`new:${plainName(person.name)}`,teacherName:person.name};
  // Somebody the website does not know yet still shows a clash, so trying out a new teacher works.
  return person.id?full:{code:'teacherNew',params:{text:person.name},lesson:full};
}

/* ── what would change ── */

export interface DayChange{classId:string;shift:string;weekday:number;before:SheetDayType;type:SheetDayType;
  lessons:SheetLesson[];added:SheetLesson[];removed:SheetLesson[]}
export interface SheetPlan{marks:SheetMark[];changes:DayChange[];tables:number;lessons:number;noTeacher:number}

const keyOf=(lesson:SheetLesson,group=true)=>JSON.stringify([lesson.start,lesson.end,subjectName(lesson.subjectBn),lesson.teacher,roomKey(lesson.room),group?lesson.group:'']);
const subjectName=(value:string)=>whole(value)?subjectKey(value):plainName(value);
const dayKey=(row:{classId:string;shift:string;weekday:number})=>`${row.classId}|${row.shift}|${row.weekday}`;

/**
 * Read the sheet beside the routine of today. A class, shift, department or weekday the sheet does not have
 * stays as it is. The same lesson in every department's table is one lesson of the whole class.
 */
export function planSheet(grid:Grid,tables:readonly Pick<SheetTable,'classId'|'shift'|'group'|'titles'>[],names:SheetNames,stored:readonly StoredDay[]):SheetPlan{
  const {tables:read,marks}=readGrid(grid,tables,names),now=new Map(stored.map(day=>[dayKey(day),day]));
  const titleOf=(classId:string,shift:string,group:string)=>tables.find(table=>table.classId===classId&&table.shift===shift&&(!group||table.group===group))?.titles[0]||'';
  const changes:DayChange[]=[],slots:RoutineSlot[]=[],boxes=new Map<string,{row:number;col:number}[]>(),covered=new Set<string>();
  const add=(lesson:SheetLesson,day:{classId:string;shift:string;weekday:number},teacherName:string,cells:{row:number;col:number}[])=>{
    const periodId=`${slots.length}`;boxes.set(periodId,cells);
    slots.push({periodId,classId:day.classId,weekday:day.weekday,start:lesson.start,end:lesson.end,teacher:lesson.teacher,room:lesson.room,
      className:titleOf(day.classId,day.shift,lesson.group),subject:lesson.subjectBn,teacherName});
  };
  const nameOf=(id:string)=>names.teachers.find(row=>row.id===id)?.name||'';
  let lessons=0,noTeacher=0;
  for(const {classId,shift} of [...new Map(read.map(({table})=>[`${table.classId}|${table.shift}`,table])).values()]){
    const mine=read.filter(row=>row.table.classId===classId&&row.table.shift===shift),parts=mine.map(row=>row.table.group).filter(Boolean) as string[],everybody=mine.some(row=>!row.table.group);
    for(let weekday=0;weekday<7;weekday++){
      const here=mine.filter(row=>row.days.has(weekday));
      if(!here.length)continue;
      const day={classId,shift,weekday},was=now.get(dayKey(day)),before=was?.lessons||[];
      covered.add(dayKey(day));
      // A department without a table of its own is not part of this sheet.
      const next:{lesson:SheetLesson;cells:{row:number;col:number}[];teacherName:string}[]=everybody?[]
        :before.filter(lesson=>lesson.group&&!parts.includes(lesson.group)).map(lesson=>({lesson,cells:[],teacherName:nameOf(lesson.teacher)}));
      const merged=new Map<string,{row:ReadLesson;groups:string[];cells:{row:number;col:number}[]}>();
      for(const {table,days} of here)for(const lesson of days.get(weekday)!.lessons){
        const key=keyOf({...lesson,group:''},false),held=merged.get(key)||{row:lesson,groups:[],cells:[]};
        held.groups.push(table.group);held.cells.push({row:lesson.row,col:lesson.col});merged.set(key,held);
      }
      for(const [key,{row,groups,cells}] of merged){
        const {start,end,subjectBn,subjectEn,teacher,room,teacherName}=row,base={start,end,subjectBn,subjectEn,teacher,room};
        const had=[...new Set(before.filter(lesson=>keyOf(lesson,false)===key&&(!lesson.group||parts.includes(lesson.group))).map(lesson=>lesson.group))];
        const reach=had.includes('')?parts:had,own=[...new Set(groups)].filter(Boolean);
        const all=groups.includes('')||parts.length>1&&own.length===parts.length;
        // Written as it already is, when it reaches the same students: "everybody" and "each department" are one thing.
        const written=!groups.includes('')&&had.length&&reach.length===own.length&&reach.every(group=>own.includes(group))?had:all?['']:own;
        for(const group of written)next.push({lesson:{...base,group},cells,teacherName});
        lessons++;if(!teacher)noTeacher++;
      }
      next.sort((a,b)=>a.lesson.start.localeCompare(b.lesson.start)||a.lesson.group.localeCompare(b.lesson.group));
      for(const row of next)add(row.lesson,day,row.teacherName,row.cells);

      const type:SheetDayType=here.some(row=>row.days.get(weekday)!.exam)?'exam':next.length?'class':'off';
      const old:SheetDayType=was?.dayType==='exam'?'exam':!was||was.dayType==='off'||!before.length?'off':'class';
      if(type==='off'&&old==='off')continue;
      const visible=old==='off'?[]:before,pool=visible.map(lesson=>keyOf(lesson)),added:SheetLesson[]=[];
      for(const {lesson} of next){const at=pool.indexOf(keyOf(lesson));if(at>=0)pool.splice(at,1);else added.push(lesson)}
      const removed=visible.filter(lesson=>{const at=pool.indexOf(keyOf(lesson));if(at<0)return false;pool.splice(at,1);return true});
      if(type!==old||added.length||removed.length)changes.push({...day,before:old,type,lessons:next.map(row=>row.lesson),added,removed});
    }
  }
  for(const day of stored)if(day.dayType!=='off'&&!covered.has(dayKey(day)))for(const lesson of day.lessons)add(lesson,day,nameOf(lesson.teacher),[]);
  for(const slot of slots){
    const cells=boxes.get(slot.periodId!)!;
    if(!cells.length)continue;
    // Two lessons of one table at one time already carry their own mark.
    for(const clash of clashesFor(slot,slots))if(clash.otherClass!==slot.className)for(const cell of cells)
      if(!marks.some(mark=>mark.row===cell.row&&mark.col===cell.col&&mark.code===(clash.kind==='teacher'?'clashTeacher':'clashRoom')&&mark.params.other===clash.otherClass))
        marks.push({...cell,kind:'clash',code:clash.kind==='teacher'?'clashTeacher':'clashRoom',
          params:{who:clash.who,other:clash.otherClass,subject:findSubject(clash.otherSubject,names.subjects)?.short||clash.otherSubject,time:writeRange({start:clash.otherStart,end:clash.otherEnd})}});
  }
  return {marks,changes,tables:read.length,lessons,noTeacher};
}

/** Every department word a heading may end in. */
// i18n-scan-allow-start: words a person may type into the sheet
export const GROUP_WORDS:Record<Department,string[]>={'':[''],science:['Science','Sci','বিজ্ঞান'],commerce:['Commerce','BS','Business Studies','ব্যবসায় শিক্ষা','ব্যবসা','কমার্স'],arts:['Arts','Humanities','মানবিক','আর্টস']};
// i18n-scan-allow-end
export const GROUP_LIST:readonly Department[]=['',...STUDENT_GROUPS];
/** "B7" from a row and a column counted from zero. */
export const cellName=({row,col}:{row:number;col:number}):string=>{let name='',left=col+1;for(;left>0;left=Math.floor((left-1)/26))name=String.fromCharCode(65+(left-1)%26)+name;return `${name}${row+1}`};
