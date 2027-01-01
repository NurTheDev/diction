/** The routine spreadsheet on the server: the tab it starts with, what a sent tab would change, and using it. */
import {createHash,randomBytes} from 'node:crypto';
import mongoose from 'mongoose';
import bn from '@/messages/bn.json';
import en from '@/messages/en.json';
import {CenterClassGroup} from '@/models/CenterRecords';
import {MasterRoutine} from '@/models/Routine';
import {RoutineSheet,type SheetKey} from '@/models/RoutineSheet';
import {purgeAtFor} from '@/models/recycle';
import {audit} from '@/lib/admin/helpers';
import {CLASS_SHIFT_KEYS,SAVED_SHIFT_WORDS,WHOLE_CLASS,routineShiftWords,shiftIn,shiftLabelsOf} from '@/lib/classes/class-shared';
import type {MasterDoc} from './bulk';
import {activeTracks,type Department} from './centre-plan';
import {centreBoard,saveJobs} from './centre-week';
import {dayTypeOf} from './day';
import {refreshRoutine} from './engine';
import {recordHistory} from './history';
import {actorName,routineClasses,teacherOptions} from './read';
import {GROUP_LIST,GROUP_WORDS,findSubject,planSheet,plainName,shortNames,slotsOf,writeGrid,
  type Grid,type SheetFrame,type SheetNames,type SheetPlan,type SheetSubject,type SheetTable,type StoredDay} from './sheet-grid';
import {SUBJECT_NAMES,hasDepartments} from './subject-names';
import {clockMinutes,clockOfMinutes} from './time';

const hashOf=(token:string)=>createHash('sha256').update(token).digest('hex');

/* ── names ── */

/** The centre's own short words; every other subject is written in full. */
const SHORT:Record<string,string>={'Mathematics':'Math','General Science':'GS','Higher Mathematics':'HM','Finance & Banking':'Finance','Business Studies':'BE','Bangladesh & Global Studies':'BGS'};
/** The names tab: the website's teachers with the short names the office chose, and the subjects. `grid` is that tab as it is now. */
async function sheetNames(grid:Grid,used:readonly {bn:string;en:string}[]):Promise<SheetNames>{
  const rows=grid.slice(1).map(row=>row.map(value=>String(value??'').trim())),people=await teacherOptions();
  const kept=new Map(rows.filter(row=>row[0]&&people.some(person=>person.id===row[2])).map(row=>[row[2],row[0]]));
  const teachers=shortNames(people,kept);
  for(const [short,name='',id] of rows){
    const word=plainName(name||short);
    if(word&&!id&&!teachers.some(row=>plainName(row.name)===word))teachers.push({id:'',name:name||short,short:short||name});
  }
  const subjects:SheetSubject[]=[];
  for(const row of rows)if((row[4]||row[5])&&!subjects.some(one=>plainName(one.bn)===plainName(row[5]||row[4])))subjects.push({short:row[4]||row[5],bn:row[5]||row[4],en:row[6]||''});
  for(const name of [...SUBJECT_NAMES,...used])if(name.bn&&!findSubject(name.bn,subjects))
    subjects.push({...name,short:[SHORT[name.en],name.en].find(word=>word&&!subjects.some(row=>plainName(row.short)===plainName(word)))||name.bn});
  return {teachers,subjects};
}
export const namesGridOf=({teachers,subjects}:SheetNames):Grid=>Array.from({length:Math.max(teachers.length,subjects.length)},(_,index)=>{
  const person=teachers[index],subject=subjects[index];
  return [person?.short||'',person?.name||'',person?.id||'','',subject?.short||'',subject?.bn||'',subject?.en||''];
});

/* ── the routine of today, as tables ── */

const LABELS=[en,bn].map(words=>shiftLabelsOf(key=>words.classAdmin[key]));
async function storedWeek():Promise<{classes:Awaited<ReturnType<typeof routineClasses>>;days:StoredDay[]}>{
  const classes=await routineClasses('en');
  const docs=await MasterRoutine.find({classGroup:{$in:classes.map(group=>group.id)}}).lean<MasterDoc[]>();
  return {classes,days:docs.map(doc=>({classId:String(doc.classGroup),shift:doc.shift,weekday:doc.weekday,dayType:dayTypeOf(doc.dayType),
    lessons:doc.periods.filter(period=>!period.deletedAt).map(period=>({start:period.start,end:period.end,subjectBn:period.subject.bn,subjectEn:period.subject.en||'',
      teacher:String(period.teacher||''),room:period.room||'',group:period.group||''})).sort((a,b)=>a.start.localeCompare(b.start))}))};
}
type Titled=Pick<SheetTable,'classId'|'shift'|'group'|'titles'>;
/** Every table the sheet may hold, with every way its heading may be written: "Class 9 (Day) Commerce", "Class-9 BS (Day)". */
function titledTables({classes,days}:Awaited<ReturnType<typeof storedWeek>>,shiftsOf:ReadonlyMap<string,string[]>):Titled[]{
  return classes.flatMap(group=>{
    const shifts=[...new Set([...(shiftsOf.get(group.id)||[]),...days.filter(day=>day.classId===group.id).map(day=>day.shift)])];
    return shifts.flatMap(shift=>GROUP_LIST.filter(part=>!part||hasDepartments(group)||days.some(day=>day.classId===group.id&&day.lessons.some(lesson=>lesson.group===part))).map((part):Titled=>{
      const names=[group.nameEn||group.nameBn,group.nameBn],// The old sheets said Day and Evening, which are the keys these shifts are kept under.
      words=[...LABELS.map(labels=>shiftIn(shift,labels)),shift===WHOLE_CLASS?'':CLASS_SHIFT_KEYS[SAVED_SHIFT_WORDS.indexOf(shift)]||shift,...(shifts.length===1?['']:[])];
      return {classId:group.id,shift,group:part,titles:names.flatMap(name=>words.flatMap(word=>GROUP_WORDS[part].flatMap(suffix=>
        [[name,word&&`(${word})`,suffix],[name,suffix,word&&`(${word})`]].map(list=>list.filter(Boolean).join(' ')))))};
    }));
  });
}
const most=(values:string[])=>[...values.reduce((map,value)=>map.set(value,(map.get(value)||0)+1),new Map<string,number>())].sort((a,b)=>b[1]-a[1])[0]?.[0]||'';

export interface SheetStart{grid:Grid;names:Grid;frames:SheetFrame[]}
/** A fresh tab: every running class with the routine it has today, in the order of the day. */
export async function startSheet(names:Grid):Promise<SheetStart>{
  const [stored,board]=await Promise.all([storedWeek(),centreBoard('en')]);
  const shiftsOf=new Map(board.classes.map(item=>[item.id,[...new Set(item.plan.tracks.map(track=>track.shift))]]));
  const titled=titledTables(stored,shiftsOf),words=await sheetNames(names,usedSubjects(stored.days));
  const bands=new Map<string,SheetTable[]>();
  for(const item of board.classes){
    const mine=stored.days.filter(day=>day.classId===item.id);
    for(const shift of [...new Set([...shiftsOf.get(item.id)!,...mine.map(day=>day.shift)])]){
      const days=mine.filter(day=>day.shift===shift),lessons=days.flatMap(day=>day.dayType==='off'?[]:day.lessons);
      if(!lessons.length&&!item.plan.on)continue;
      const tracks=activeTracks(item.plan).filter(track=>track.shift===shift);
      const own=GROUP_LIST.filter(part=>part&&lessons.some(lesson=>lesson.group===part));
      const parts:Department[]=own.length?own:lessons.length||!tracks.length?['']:tracks.map(track=>track.group);
      for(const group of parts){
        const track=tracks.find(row=>row.group===group)||tracks[0],start=clockMinutes(track?.start||'09:20');
        const week=Array.from({length:7},(_,weekday)=>{const day=days.find(row=>row.weekday===weekday);
          return {type:day?.dayType||'off' as const,lessons:!day||day.dayType==='off'?[]:day.lessons.filter(lesson=>!lesson.group||!group||lesson.group===group)}});
        const here=week.flatMap(day=>day.lessons);
        const table={...titled.find(row=>row.classId===item.id&&row.shift===shift&&row.group===group)!,room:here.length?most(here.map(lesson=>lesson.room)):track?.room||'',days:week,
          slots:slotsOf(week,Array.from({length:item.plan.perDay},(_,index)=>({start:clockOfMinutes(start+index*item.plan.minutes),end:clockOfMinutes(start+(index+1)*item.plan.minutes)})))};
        bands.set(shift,[...(bands.get(shift)||[]),table]);
      }
    }
  }
  const order=(shift:string)=>shift===WHOLE_CLASS?-1:(SAVED_SHIFT_WORDS.indexOf(shift)+10)%10;
  return {...writeGrid([...bands].sort((a,b)=>order(a[0])-order(b[0])).map(([,tables])=>tables),words),names:namesGridOf(words)};
}
const usedSubjects=(days:readonly StoredDay[])=>[...new Map(days.flatMap(day=>day.lessons.map(lesson=>[lesson.subjectBn,{bn:lesson.subjectBn,en:lesson.subjectEn}] as const))).values()];

export interface SheetCheck extends SheetPlan{names:SheetNames;classTitles:Map<string,{bn:string;en:string}>}
/** What a tab says, beside the routine of this moment. Writes nothing. */
export async function checkSheet(grid:Grid,names:Grid):Promise<SheetCheck>{
  const stored=await storedWeek();
  // The shifts a class runs, with the words its routine is saved under.
  const shiftsOf=new Map(stored.classes.map(group=>[group.id,shiftsIn(group)]));
  const words=await sheetNames(names,usedSubjects(stored.days)),titles=titledTables(stored,shiftsOf);
  return {...planSheet(grid,titles,words,stored.days),names:words,classTitles:new Map(stored.classes.map(group=>[group.id,{bn:group.nameBn,en:group.nameEn||group.nameBn}]))};
}
const shiftsIn=(group:{shift:string;shifts:string[]})=>{const words=routineShiftWords(group,SAVED_SHIFT_WORDS);return words.length?words:[WHOLE_CLASS]};
export const sheetSummary=(check:SheetCheck)=>{
  const errors=check.marks.filter(mark=>mark.kind==='error').length;
  return {errors,clashes:check.marks.length-errors,changes:check.changes.length,tables:check.tables,noTeacher:check.noTeacher};
};

/* ── the link and the draft ── */

export async function linkSheet(actor:string,key:SheetKey='sheet'):Promise<string>{
  const token=randomBytes(24).toString('hex');
  await RoutineSheet.updateOne({key},{$set:{tokenHash:hashOf(token),linkedBy:actor,seenAt:null}},{upsert:true});
  await audit(actor,'routine.sheet.link',key);
  return token;
}
export async function sheetKnows(token:string,key:SheetKey='sheet'):Promise<boolean>{
  return !!await RoutineSheet.findOneAndUpdate({key,tokenHash:hashOf(token)},{$set:{seenAt:new Date()}}).select('_id').lean();
}
export async function keepDraft(grid:Grid,names:Grid,key:SheetKey='sheet'):Promise<void>{
  await RoutineSheet.updateOne({key},{$set:{draft:{grid:JSON.stringify(grid),names:JSON.stringify(names),sentAt:new Date()}}});
}
export async function dropDraft(actor:string,key:SheetKey='sheet'):Promise<void>{
  await RoutineSheet.updateOne({key},{$set:{draft:null}});
  await audit(actor,'routine.sheet.drop',key);
}
/** What was on the screen: the same changes give the same word. */
const signOf=(plan:SheetPlan)=>createHash('sha256').update(JSON.stringify(plan.changes)).digest('hex');
export interface SheetState{linked:boolean;seenAt:Date|null;usedAt:Date|null;draft:{sentAt:Date;sign:string;check:SheetCheck}|null}
export async function sheetState():Promise<SheetState>{
  const row=await RoutineSheet.findOne({key:'sheet'}).lean();
  const check=row?.draft?await checkSheet(JSON.parse(row.draft.grid) as Grid,JSON.parse(row.draft.names) as Grid):null;
  return {linked:!!row?.tokenHash,seenAt:row?.seenAt||null,usedAt:row?.usedAt||null,draft:check?{sentAt:row!.draft!.sentAt,sign:signOf(check),check}:null};
}

export type ApplySheetOutcome={status:'ok';days:number}|{status:'none'|'errors'|'changed'};
/** Write the sent sheet into the weekly routine: only the days that differ, all of them or none. */
export async function applySheet({sign,actor}:{sign:string;actor:string}):Promise<ApplySheetOutcome>{
  const draft=(await sheetState()).draft;
  if(!draft)return {status:'none'};
  const {check}=draft;
  if(check.marks.some(mark=>mark.kind==='error'))return {status:'errors'};
  if(draft.sign!==sign)return {status:'changed'};
  const who=await actorName(actor),classIds=[...new Set(check.changes.map(change=>change.classId))];
  const labels=new Map((await CenterClassGroup.find({_id:{$in:classIds}}).select('name').lean<{_id:unknown;name:{bn:string;en?:string}}[]>()).map(row=>[String(row._id),{bn:row.name.bn,en:row.name.en||''}]));
  const session=await mongoose.startSession();
  try{
    await session.withTransaction(async()=>{
      for(const change of check.changes){
        const {classId,shift,weekday,type,lessons}=change,label=labels.get(classId)!;
        const doc=await MasterRoutine.findOneAndUpdate({classGroup:classId,shift,weekday},
          {$set:{classLabel:label,active:true,dayType:type},$setOnInsert:{classGroup:classId,shift,weekday,createdBy:actor,periods:[]}},
          {upsert:true,new:true,setDefaultsOnInsert:true,runValidators:true,session}) as unknown as MasterDoc;
        const now=new Date(),left=doc.periods.filter(period=>!(period.deletedAt instanceof Date));
        // A lesson keeps its place, its note and its shared session when it is the same one with something changed.
        const take=(match:(period:typeof left[number])=>boolean)=>{const at=left.findIndex(match);return at<0?undefined:left.splice(at,1)[0]};
        const waiting:{lesson:typeof lessons[number];order:number}[]=[];
        const write=(period:typeof left[number],lesson:typeof lessons[number],order:number)=>{
          const same=period.subject.bn===lesson.subjectBn||findSubject(period.subject.bn,check.names.subjects)?.bn===lesson.subjectBn;
          Object.assign(period,{start:lesson.start,end:lesson.end,teacher:lesson.teacher?new mongoose.Types.ObjectId(lesson.teacher):null,room:lesson.room,group:lesson.group,order});
          if(!same)period.subject={bn:lesson.subjectBn,en:lesson.subjectEn};
        };
        lessons.forEach((lesson,index)=>{
          const same=take(period=>period.start===lesson.start&&period.end===lesson.end&&(period.group||'')===lesson.group&&String(period.teacher||'')===lesson.teacher&&findSubject(period.subject.bn,check.names.subjects)?.bn===lesson.subjectBn);
          if(same)write(same,lesson,index+1);else waiting.push({lesson,order:index+1});
        });
        for(const {lesson,order} of waiting){
          const near=take(period=>period.start===lesson.start&&(period.group||'')===lesson.group);
          if(near)write(near,lesson,order);
          else doc.periods.push({start:lesson.start,end:lesson.end,subject:{bn:lesson.subjectBn,en:lesson.subjectEn},teacher:lesson.teacher||null,room:lesson.room,
            jointWith:null,order,note:'',group:lesson.group,source:'own',masterPeriod:null});
        }
        for(const period of left){period.deletedAt=now;period.deletedBy=new mongoose.Types.ObjectId(actor);period.purgeAt=purgeAtFor(now)}
        recordHistory(doc,{actor,actorName:who,code:'weekSheet',params:{count:lessons.length}});
        await doc.save({session});
      }
      for(const classId of classIds){
        const docs=await MasterRoutine.find({classGroup:classId,dayType:{$ne:'off'}}).session(session).lean<MasterDoc[]>();
        // One sitting of several shifts is one period of work.
        const sittings=new Map(docs.flatMap(doc=>doc.periods.filter(period=>!period.deletedAt&&period.teacher).map(period=>
          [[doc.weekday,period.start,period.teacher,period.subject.bn].join('|'),{teacher:String(period.teacher),subjectBn:period.subject.bn,subjectEn:period.subject.en}] as const)));
        await saveJobs({classId,label:labels.get(classId)!,lessons:[...sittings.values()],teachers:new Map(check.names.teachers.map(row=>[row.id,row.name])),actor,session});
      }
      await RoutineSheet.updateOne({key:'sheet'},{$set:{draft:null,usedAt:new Date()}},{session});
    });
  }finally{await session.endSession()}
  await audit(actor,'routine.sheet.use',`${check.changes.length}`);
  refreshRoutine();
  return {status:'ok',days:check.changes.length};
}
