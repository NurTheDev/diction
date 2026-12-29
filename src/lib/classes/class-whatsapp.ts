/** Every WhatsApp group of the centre: one for each shift of each class, with its numbers and its link. */
import mongoose from 'mongoose';
import {dhakaCalendar,type YearMonth} from '@/lib/center/month-status';
import type {ClassStepRow} from '@/lib/center/student-changes';
import {CenterClassGroup,CenterStudent} from '@/models/CenterRecords';
import {Lead} from '@/models/Lead';
import {isStudentGroup,STUDENT_GROUPS} from '@/lib/exams/subject-groups';
import {classBadge,inClassOrder,nextPlace,splitsIntoGroups,type ClassPlace} from './class-catalog';
import {CLASS_SHIFT_KEYS,isShiftKey,oneShift} from './class-shared';
import {setupName} from './class-setup-db';
import {FIELDS,place,shiftsOf,targetAt,type Group} from './new-year';
import {keptShift,newYearStep,type NewYearAnswer} from './new-year-rules';
import {classNumbers,contactPrefix,entryOf,groupLabel,groupLinkOf,linkHolder,type ClassNumber,type ClassPerson,type GroupLinks,type WhatsappLabels} from './whatsapp-rules';

const RUNNING={$in:['active','on_hold']};
const LINKS='whatsappLink whatsappShifts whatsappByGroup';
type Row=Group&GroupLinks;
type Pupil=Omit<ClassPerson,'name'>&{name:{bn:string;en?:string};classGroup:unknown;examShift?:string;group?:string;startMonth:YearMonth;classHistory:ClassStepRow[];newYear?:NewYearAnswer};
type Person=ClassPerson&{group?:string;from:string};
export interface WhatsappGroup{classId:string;shift:string;group:string;/** The class, department and shift in words. */label:string;/** The office's own name for the group, or ''. */ownName:string;/** What people read: the own name, else the label. */name:string;
  /** Only a class 9 or up can have a group for each department. */canSplit:boolean;split:boolean;className:string;prefix:string;link:string;students:number;/** Next year's list: who moves up into it, and from which class. */moving:{from:string;count:number}[];numbers:ClassNumber[];/** Numbers the link was already sent to. */invited:string[];
  /** The link belongs to a wider group, not to this one alone. */shared:boolean}
export interface WhatsappBoard{groups:WhatsappGroup[];/** Students who have no shift, or no department, although their class has groups for each. */unplaced:{classId:string;name:string;count:number;missing:'shift'|'group'|'year'}[];
  /** Classes the students move up to that are not open in this year: without them nobody can move. */closed:{place:ClassPlace;name:string;count:number}[]}

const shiftList=(row:Group)=>shiftsOf(row).filter(oneShift);

/**
 * The groups of one year. For next year, each student is put where 1 January will put them (the same rules as
 * `runNewYear`), so the groups can be ready before the first class. Nothing is written.
 */
export async function whatsappBoard(year:number,locale:string,labels:WhatsappLabels,now:Date=new Date()):Promise<WhatsappBoard>{
  const ahead=year>dhakaCalendar(now).year;
  const rows=await CenterClassGroup.find({academicYear:{$lte:year},active:true}).select(`${FIELDS} ${LINKS}`).sort({order:1,_id:1}).lean<Row[]>();
  const byId=new Map(rows.map(row=>[String(row._id),row])),current=rows.filter(row=>row.academicYear===year);
  const pupils=await CenterStudent.find({classGroup:{$in:rows.map(row=>row._id)},status:RUNNING})
    .select('name studentPhone guardianPhone altPhone hasWhatsapp noWhatsapp classGroup examShift group startMonth classHistory newYear').sort({'name.bn':1,_id:1}).limit(5000).lean<Pupil[]>();
  const rosters=new Map<string,Map<string,Person[]>>(),closed=new Map<ClassPlace,number>(),asked=new Map<string,number>();
  for(const pupil of pupils){
    const own=byId.get(String(pupil.classGroup))!,level=place(own);
    // A batch whose exam year is over; a class the center made itself has no level and simply goes on.
    const step=own.academicYear===year-1&&level?newYearStep(pupil,year):null;
    if(own.academicYear<year&&level&&!nextPlace(level)&&step!=='stays'&&step!=='ask')continue;
    // Nobody has said yet which class this student is in next year: no group is guessed.
    if(step==='ask'){asked.set(String(own._id),(asked.get(String(own._id))||0)+1);continue}
    const goal=step==='stays'?level:step?nextPlace(level):null;
    // Shown under the old class they would look like a second "Class 4".
    if(goal&&!current.some(row=>place(row)===goal)){closed.set(goal,(closed.get(goal)||0)+1);continue}
    const target=ahead?targetAt(goal,own,current):null;
    const to=target||own,shift=target?keptShift(pupil.examShift,shiftsOf(own)):oneShift(pupil.examShift),id=String(to._id);
    const roster=rosters.get(id)||new Map<string,Person[]>();
    roster.set(shift,[...roster.get(shift)||[],{...pupil,name:(locale==='en'&&pupil.name.en)||pupil.name.bn,from:target?(locale==='en'&&own.name.en)||own.name.bn:''}]);
    rosters.set(id,roster);
  }
  // A number ticked "WhatsApp" when the family first came as a visitor is already known.
  const numbers=[...new Set(pupils.flatMap(pupil=>[pupil.studentPhone,pupil.guardianPhone,pupil.altPhone]).filter(Boolean))];
  const visitors=numbers.length?await Lead.find({phones:{$elemMatch:{normalized:{$in:numbers},whatsapp:true}}}).select('phones').lean<{phones:{normalized:string;whatsapp?:boolean}[]}[]>():[];
  const known=new Set(visitors.flatMap(row=>row.phones.filter(phone=>phone.whatsapp).map(phone=>phone.normalized)));

  const board:WhatsappBoard={groups:[],unplaced:[...asked].map(([classId,count])=>{const {name}=byId.get(classId)!;return {classId,name:(locale==='en'&&name.en)||name.bn,count,missing:'year' as const}}),closed:[...closed].map(([at,count])=>({place:at,name:setupName(at)[locale==='en'?'en':'bn'],count}))};
  for(const row of inClassOrder(rows.filter(row=>row.academicYear===year||rosters.has(String(row._id))),row=>({id:String(row._id),name:row.name,level:row.level,year}))){
    const classId=String(row._id),roster=rosters.get(classId)||new Map<string,Person[]>(),runs=shiftList(row);
    const shifts=[...CLASS_SHIFT_KEYS.filter(key=>runs.includes(key)||roster.has(key)),...runs.filter(word=>!isShiftKey(word))];
    const name=(locale==='en'&&row.name.en)||row.name.bn,badge=classBadge({id:classId,name:row.name,level:row.level,year});
    const canSplit=splitsIntoGroups({id:classId,name:row.name,level:row.level,year})===true,split=canSplit&&!!row.whatsappByGroup;
    let noGroup=0;
    for(const shift of shifts.length?shifts:['']){
      const everyone=shifts.length<2?[...roster.values()].flat():roster.get(shift)||[];
      if(split)noGroup+=everyone.filter(person=>!isStudentGroup(person.group)).length;
      for(const group of split?STUDENT_GROUPS:['']){
        const people=group?everyone.filter(person=>person.group===group):everyone,own=entryOf(row,shift,group),label=groupLabel(name,shift,group,labels),link=groupLinkOf(row,shift,group)||'';
        board.groups.push({classId,shift,group,label,ownName:own?.name||'',name:own?.name||label,canSplit,split,className:name,prefix:contactPrefix(badge,year,shift,group),link,students:people.length,
          moving:[...new Set(people.map(person=>person.from).filter(Boolean))].map(from=>({from,count:people.filter(person=>person.from===from).length})),
          numbers:classNumbers(people,known),invited:entryOf(row,...linkHolder(row,shift,group))?.invited||[],shared:!!link&&!own?.link&&(split||shifts.length>1)});
      }
    }
    if(noGroup)board.unplaced.push({classId,name,count:noGroup,missing:'group'});
    const count=shifts.length<2?0:[...roster].reduce((sum,[shift,people])=>shifts.includes(shift)?sum:sum+people.length,0);
    if(count)board.unplaced.push({classId,name,count,missing:'shift'});
  }
  return board;
}

type FamilyGroup={link:string;shift:string;group:string;name:{bn:string;en?:string};ownName:string};
/** The running classes that have a group, and for a student of one of them: which group is theirs. */
export async function linkedClasses(filter:object={}):Promise<Map<string,(shift:string|undefined,group:string|undefined)=>FamilyGroup|null>>{
  const rows=await CenterClassGroup.find({...filter,active:true,$or:[{whatsappLink:{$gt:''}},{'whatsappShifts.link':{$gt:''}}]}).select(`${FIELDS} ${LINKS}`).lean<Row[]>();
  return new Map(rows.map(row=>[String(row._id),(ownShift:string|undefined,ownGroup:string|undefined)=>{
    const shift=keptShift(ownShift,shiftList(row)),group=row.whatsappByGroup&&isStudentGroup(ownGroup)?ownGroup:'',link=groupLinkOf(row,shift,group);
    return link?{link,shift,group,name:row.name,ownName:entryOf(row,shift,group)?.name||''}:null;
  }]));
}

/** The groups of the classes, shifts and departments these students are in now. A student without a link has none. */
export async function familyWhatsappGroups(studentIds:readonly string[],locale:string,labels:WhatsappLabels):Promise<{name:string;link:string}[]>{
  if(!studentIds.length)return [];
  const students=await CenterStudent.find({_id:{$in:studentIds.map(id=>new mongoose.Types.ObjectId(id))},status:RUNNING}).select('classGroup examShift group').lean<{classGroup:unknown;examShift?:string;group?:string}[]>();
  const classes=await linkedClasses({_id:{$in:students.map(row=>row.classGroup)}}),found=new Map<string,string>();
  for(const student of students){
    const group=classes.get(String(student.classGroup))?.(student.examShift,student.group);
    if(group)found.set(group.link,group.ownName||groupLabel((locale==='en'&&group.name.en)||group.name.bn,group.shift,group.group,labels));
  }
  return [...found].map(([link,name])=>({name,link}));
}
