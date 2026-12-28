/** Every WhatsApp group of the centre: one for each shift of each class, with its numbers and its link. */
import mongoose from 'mongoose';
import {dhakaCalendar,type YearMonth} from '@/lib/center/month-status';
import type {ClassStepRow} from '@/lib/center/student-changes';
import {CenterClassGroup,CenterStudent} from '@/models/CenterRecords';
import {Lead} from '@/models/Lead';
import {classBadge,inClassOrder,nextPlace} from './class-catalog';
import {CLASS_SHIFT_KEYS,isShiftKey,nameWithShift,oneShift,type ShiftLabels} from './class-shared';
import {FIELDS,place,shiftsOf,targetAt,type Group} from './new-year';
import {joinsThisYear,keptShift} from './new-year-rules';
import {classNumbers,contactPrefix,groupInvite,groupLinkOf,type ClassNumber,type ClassPerson} from './whatsapp-rules';

const RUNNING={$in:['active','on_hold']};
type Links={whatsappLink?:string;whatsappShifts?:{shift:string;link:string}[]};
type Row=Group&Links;
type Pupil=Omit<ClassPerson,'name'>&{name:{bn:string;en?:string};classGroup:unknown;examShift?:string;startMonth:YearMonth;classHistory:ClassStepRow[]};
export interface WhatsappGroup{classId:string;shift:string;name:string;prefix:string;link:string;students:number;numbers:ClassNumber[];
  /** The link belongs to the whole class, not to this shift alone. */shared:boolean}
export interface WhatsappBoard{groups:WhatsappGroup[];/** Students of a class with several shifts who are in none of them yet. */unplaced:{classId:string;name:string;count:number}[]}

const shiftList=(row:Group)=>shiftsOf(row).filter(oneShift);

/**
 * The groups of one year. For next year, each student is put where 1 January will put them (the same rules as
 * `runNewYear`), so the groups can be ready before the first class. Nothing is written.
 */
export async function whatsappBoard(year:number,locale:string,labels:ShiftLabels,now:Date=new Date()):Promise<WhatsappBoard>{
  const ahead=year>dhakaCalendar(now).year;
  const rows=await CenterClassGroup.find({academicYear:{$lte:year},active:true}).select(`${FIELDS} whatsappLink whatsappShifts`).sort({order:1,_id:1}).lean<Row[]>();
  const byId=new Map(rows.map(row=>[String(row._id),row])),current=rows.filter(row=>row.academicYear===year);
  const pupils=await CenterStudent.find({classGroup:{$in:rows.map(row=>row._id)},status:RUNNING})
    .select('name studentPhone guardianPhone altPhone hasWhatsapp noWhatsapp classGroup examShift startMonth classHistory').sort({'name.bn':1,_id:1}).limit(5000).lean<Pupil[]>();
  const rosters=new Map<string,Map<string,ClassPerson[]>>();
  for(const pupil of pupils){
    const own=byId.get(String(pupil.classGroup))!,level=place(own);
    // A batch whose exam year is over; a class the center made itself has no level and simply goes on.
    if(own.academicYear<year&&level&&!nextPlace(level))continue;
    const target=ahead&&own.academicYear===year-1?targetAt(joinsThisYear(pupil,year)?level:nextPlace(level),own,current):null;
    const to=target||own,shift=target?keptShift(pupil.examShift,shiftsOf(own)):oneShift(pupil.examShift),id=String(to._id);
    const roster=rosters.get(id)||new Map<string,ClassPerson[]>();
    roster.set(shift,[...roster.get(shift)||[],{...pupil,name:(locale==='en'&&pupil.name.en)||pupil.name.bn}]);
    rosters.set(id,roster);
  }
  // A number ticked "WhatsApp" when the family first came as a visitor is already known.
  const numbers=[...new Set(pupils.flatMap(pupil=>[pupil.studentPhone,pupil.guardianPhone,pupil.altPhone]).filter(Boolean))];
  const visitors=numbers.length?await Lead.find({phones:{$elemMatch:{normalized:{$in:numbers},whatsapp:true}}}).select('phones').lean<{phones:{normalized:string;whatsapp?:boolean}[]}[]>():[];
  const known=new Set(visitors.flatMap(row=>row.phones.filter(phone=>phone.whatsapp).map(phone=>phone.normalized)));

  const board:WhatsappBoard={groups:[],unplaced:[]};
  for(const row of inClassOrder(rows.filter(row=>row.academicYear===year||rosters.has(String(row._id))),row=>({id:String(row._id),name:row.name,level:row.level,year}))){
    const classId=String(row._id),roster=rosters.get(classId)||new Map<string,ClassPerson[]>(),runs=shiftList(row);
    const shifts=[...CLASS_SHIFT_KEYS.filter(key=>runs.includes(key)||roster.has(key)),...runs.filter(word=>!isShiftKey(word))];
    const name=(locale==='en'&&row.name.en)||row.name.bn,badge=classBadge({id:classId,name:row.name,level:row.level,year});
    for(const shift of shifts.length?shifts:['']){
      const people=shifts.length<2?[...roster.values()].flat():roster.get(shift)||[];
      board.groups.push({classId,shift,name:nameWithShift(name,shift,labels),prefix:contactPrefix(badge,year,shift),link:groupLinkOf(row,shift)||'',students:people.length,
        numbers:classNumbers(people,known),shared:shifts.length>1&&!!groupInvite(row.whatsappLink)&&!row.whatsappShifts?.some(own=>own.shift===shift)});
    }
    const count=shifts.length<2?0:[...roster].reduce((sum,[shift,people])=>shifts.includes(shift)?sum:sum+people.length,0);
    if(count)board.unplaced.push({classId,name,count});
  }
  return board;
}

type Linked={_id:unknown;name:{bn:string;en?:string}}&Links&Pick<Group,'shift'|'shifts'>;
/** The running classes that have a group, and for a student of one of them: which group is theirs. */
export async function linkedClasses(filter:object={}):Promise<Map<string,(own:string|undefined)=>{link:string;shift:string;name:{bn:string;en?:string}}|null>>{
  const rows=await CenterClassGroup.find({...filter,active:true,$or:[{whatsappLink:{$gt:''}},{'whatsappShifts.link':{$gt:''}}]}).select(`${FIELDS} whatsappLink whatsappShifts`).lean<(Linked&Group)[]>();
  return new Map(rows.map(row=>[String(row._id),(own:string|undefined)=>{
    const shift=keptShift(own,shiftList(row)),link=groupLinkOf(row,shift);
    return link?{link,shift,name:row.name}:null;
  }]));
}

/** The groups of the classes and shifts these students are in now. A shift without a link is not named. */
export async function familyWhatsappGroups(studentIds:readonly string[],locale:string,labels:ShiftLabels):Promise<{name:string;link:string}[]>{
  if(!studentIds.length)return [];
  const students=await CenterStudent.find({_id:{$in:studentIds.map(id=>new mongoose.Types.ObjectId(id))},status:RUNNING}).select('classGroup examShift').lean<{classGroup:unknown;examShift?:string}[]>();
  const classes=await linkedClasses({_id:{$in:students.map(row=>row.classGroup)}}),found=new Map<string,string>();
  for(const student of students){
    const group=classes.get(String(student.classGroup))?.(student.examShift);
    if(group)found.set(group.link,nameWithShift((locale==='en'&&group.name.en)||group.name.bn,group.shift,labels));
  }
  return [...found].map(([link,name])=>({name,link}));
}
