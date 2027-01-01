/**
 * O1 · Class and batch management — the read side.
 *
 * The centre's classes were a list of names with an edit form folded into each row, and the four facts
 * an owner actually asks about a class — which shifts it runs, which room it sits in, how many children
 * are on it, how many batches are running — were either on another screen or nowhere at all. Counting
 * them meant opening the student list per class and reading a badge.
 *
 * So one pass reads the whole board: every class, its own facts, and the two counts beside them, each
 * count fetched in ONE aggregation over all the classes rather than one query per card. A screen that
 * costs a query per row is a screen that gets slower every term, and this one is read on the way to
 * everything else.
 *
 * What this module never reads: fees, payments, dues. A class card says how many children are enrolled;
 * what they owe is the cash desk's business and belongs to `lib/center/dues-query`.
 */
import mongoose from 'mongoose';
import {CenterClassGroup,CenterStudent} from '../../models/CenterRecords';
import {Batch} from '../../models/Academic';
import {User} from '../../models/User';
import {dhakaCalendar} from '../center/month-status';
import {CLASS_PLACES,gradeOfGroup,placeOf,splitsIntoGroups} from './class-catalog';
import {newYearArrivals} from './new-year';
import {CLASS_SHIFT_KEYS,feeStateOf,feeUnset,isShiftKey,shiftKeyOfWord,shiftWordsOf,
  type BatchOption,type ClassBoardView,type ClassCardView,type ClassFeeState,type ClassShiftKey,
  type TeacherOption} from './class-shared';

/* The words and shapes this board is built from live in `class-shared.ts`, which holds no database and
   may therefore be imported by the screen that paints it. They are handed on here so a server caller
   has one module to read from — and so nothing on the client ever has a reason to reach into this one,
   where a Mongoose model is registered at import and has nothing to register against in a browser. */
export {CLASS_SHIFT_KEYS,isShiftKey,shiftWordsOf,feeStateOf,feeUnset,shiftKeyOfWord};
export type {BatchOption,ClassBoardView,ClassCardView,ClassFeeState,ClassShiftKey,TeacherOption};

interface GroupDoc{
  _id:mongoose.Types.ObjectId;name:{bn:string;en?:string};level?:string;shift?:string;shifts?:string[];
  room?:string;academicYear:number;active?:boolean;monthlyFee?:number;feeFree?:boolean;teachers?:mongoose.Types.ObjectId[];
  updatedAt:Date;
}
interface CountRow{_id:mongoose.Types.ObjectId;n:number}
interface StudentRow extends CountRow{science:number;commerce:number;arts:number}
const inGroup=(group:string)=>({$sum:{$cond:[{$eq:['$group',group]},1,0]}});
interface BatchDoc{_id:mongoose.Types.ObjectId;titleBn:string;titleEn:string;grade:string;
  classGroup?:mongoose.Types.ObjectId|null;active?:boolean}
interface TeacherDoc{_id:mongoose.Types.ObjectId;name:string}

const localName=(name:{bn:string;en?:string},language:string):string=>
  (language==='en'?name.en||name.bn:name.bn)||name.bn;

/**
 * The class board, in one read.
 *
 * Live classes come first and in the order the centre reads them — the running year, then Class 1 to 12 — because an
 * archived class is a fact about last year rather than a card to work from. Both counts are grouped in
 * the database and matched by id here, so a centre with forty classes costs four queries rather than
 * eighty-one.
 */
export async function classBoard(language:string):Promise<ClassBoardView>{
  const groups=await CenterClassGroup.find()
    .select('name level shift shifts room academicYear active monthlyFee feeFree teachers updatedAt')
    .sort({active:-1,academicYear:-1,'name.bn':1,_id:1}).limit(400).lean<GroupDoc[]>();
  const ids=groups.map(group=>group._id);
  const [studentRows,batchRows,batches,teacherRows,coming]=await Promise.all([
    CenterStudent.aggregate([
      {$match:{classGroup:{$in:ids},status:'active',deletedAt:null}},
      {$group:{_id:'$classGroup',n:{$sum:1},science:inGroup('science'),commerce:inGroup('commerce'),arts:inGroup('arts')}},
    ]) as Promise<StudentRow[]>,
    Batch.aggregate([
      {$match:{classGroup:{$in:ids},active:true,deletedAt:null}},
      {$group:{_id:'$classGroup',n:{$sum:1}}},
    ]) as Promise<CountRow[]>,
    /* Every running batch, so one card can be given the batches that belong to it without a second
       screen. A batch with no class is offered too: assigning it is the whole point of the box. */
    Batch.find({active:true}).select('titleBn titleEn grade classGroup')
      .sort({titleBn:1,_id:1}).limit(300).lean<BatchDoc[]>(),
    User.find({role:'teacher',active:true}).select('name').sort({name:1,_id:1}).limit(300).lean<TeacherDoc[]>(),
    newYearArrivals(),
  ]);
  const studentCount=new Map(studentRows.map(row=>[String(row._id),row]));
  const batchCount=new Map(batchRows.map(row=>[String(row._id),row.n]));
  const teacherName=new Map(teacherRows.map(row=>[String(row._id),row.name]));
  const {year}=dhakaCalendar(new Date());
  /* Class 1 to 12, then the SSC and HSC batch of that year, then the center's own special classes. */
  const place=(group:GroupDoc)=>{const item={id:'',name:group.name,level:group.level,year:group.academicYear};
    const at=placeOf(item);return at?CLASS_PLACES.indexOf(at):(gradeOfGroup(item)??99)-1};
  const rank=(group:GroupDoc)=>[group.active===false?1:0,Number(group.academicYear)===year?0:1,-group.academicYear,place(group)];
  const ordered=groups.map(group=>({group,at:rank(group)}))
    .sort((a,b)=>a.at.map((value,i)=>value-b.at[i]).find(Boolean)||0).map(row=>row.group);
  const cards:ClassCardView[]=ordered.map(group=>{
    const id=String(group._id),count=studentCount.get(id);
    return {
      id,nameBn:group.name.bn,nameEn:group.name.en||'',name:localName(group.name,language),
      level:String(group.level||''),shift:String(group.shift||''),
      shifts:(group.shifts||[]).map(value=>String(value)).filter(Boolean),
      room:String(group.room||''),academicYear:Number(group.academicYear)||0,
      active:group.active!==false,monthlyFee:Number(group.monthlyFee)||0,feeFree:group.feeFree===true,
      students:count?.n??0,
      departments:splitsIntoGroups({id,name:group.name,level:group.level,year:Number(group.academicYear)})===true
        ?{science:count?.science??0,commerce:count?.commerce??0,arts:count?.arts??0}:null,
      coming:coming.get(id)??0,batches:batchCount.get(id)??0,
      teachers:(group.teachers||[]).map(value=>teacherName.get(String(value))||'').filter(Boolean),
      /* F-04 · the teachers the boxes have to open with, already ticked: names are what a card reads
         and ids are what a write posts back, and a form that guesses one from the other assigns the
         wrong teacher the moment two of them share a name. */
      teacherIds:(group.teachers||[]).map(value=>String(value)),
      revision:group.updatedAt instanceof Date?group.updatedAt.toISOString():'',
    };
  });
  const batchOptions:BatchOption[]=batches.map(batch=>({
    id:String(batch._id),
    name:(language==='en'?batch.titleEn||batch.titleBn:batch.titleBn)||batch.titleBn,
    grade:String(batch.grade||''),classId:batch.classGroup?String(batch.classGroup):'',
  }));
  /* The teachers a class may be given, read in the same pass as the names already on the cards. */
  const teacherOptions:TeacherOption[]=teacherRows.map(row=>({id:String(row._id),name:row.name}));
  return {cards,batchOptions,teacherOptions,total:cards.length};
}
