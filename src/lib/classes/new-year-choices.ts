/** The one thing 1 January cannot know: is a student who came in November or December already called by next year's class? */
import mongoose from 'mongoose';
import {dhakaCalendar,type YearMonth} from '@/lib/center/month-status';
import {acquireCenterLocks,studentLock} from '@/lib/center/import-locks';
import {CenterActivityLog,CenterClassGroup,CenterStudent} from '@/models/CenterRecords';
import {inClassOrder,nextPlace} from './class-catalog';
import {setupName} from './class-setup-db';
import {FIELDS,place,type Group} from './new-year';
import {joinsThisYear,newIntake,newYearStep,type NewYearAnswer} from './new-year-rules';

const RUNNING={$in:['active','on_hold']};
type Name={bn:string;en?:string};
type Pupil={_id:mongoose.Types.ObjectId;studentId:string;name:Name;classGroup:unknown;startMonth:YearMonth;classHistory:{classGroup:string;effectiveFrom:YearMonth}[];newYear?:NewYearAnswer};
export type NewYearRow={id:string;code:string;name:string;/** null: nobody has answered yet. */stays:boolean|null};
export type NewYearClassAsk={id:string;/** The class they are in now, and the one above it; null after the SSC or HSC. */name:string;up:string|null;
  /** Came from November on: the site asks. */asked:NewYearRow[];/** Here longer: they go up unless somebody says otherwise. */others:NewYearRow[]};
export type NewYearAsk={year:number;classes:NewYearClassAsk[];/** Still without an answer, and how many of them have a next class. */open:number;openBelow:number};

/** The 1 January that is near: the coming one from November, the last one until March. */
export function nearNewYear(now:Date=new Date()):number|null{
  const {year,month}=dhakaCalendar(now);
  return month>=11?year+1:month<=3?year:null;
}

export async function newYearAsk(locale:string,now:Date=new Date()):Promise<NewYearAsk|null>{
  const year=nearNewYear(now);
  if(!year)return null;
  const groups=(await CenterClassGroup.find({academicYear:year-1}).select(`${FIELDS} order`).sort({order:1,_id:1}).lean<Group[]>()).filter(group=>place(group));
  const pupils=await CenterStudent.find({classGroup:{$in:groups.map(group=>group._id)},status:RUNNING})
    .select('studentId name classGroup startMonth classHistory newYear').sort({'name.bn':1,_id:1}).limit(5000).lean<Pupil[]>();
  const ask:NewYearAsk={year,classes:[],open:0,openBelow:0},say=(name:Name)=>(locale==='en'&&name.en)||name.bn;
  for(const group of inClassOrder(groups,row=>({id:String(row._id),name:row.name,level:row.level,year:row.academicYear}))){
    const at=place(group)!,next=nextPlace(at),asked:NewYearRow[]=[],others:NewYearRow[]=[];
    for(const pupil of pupils){
      // Who starts in January said the year at the admission.
      if(String(pupil.classGroup)!==String(group._id)||joinsThisYear(pupil,year))continue;
      const step=newYearStep(pupil,year);
      (newIntake(pupil,year)?asked:others).push({id:String(pupil._id),code:pupil.studentId,name:say(pupil.name),stays:step==='ask'?null:step==='stays'});
      if(step==='ask'){ask.open++;if(next)ask.openBelow++}
    }
    if(asked.length||others.length)ask.classes.push({id:String(group._id),name:say(setupName(at)),up:next&&say(setupName(next)),asked,others});
  }
  return ask;
}

/** Write the answers. Only for a student who still sits in last year's class: nobody who has moved is moved by this. */
export async function saveNewYearAnswers(rows:readonly {id:string;stays:boolean}[],actor:string,now:Date=new Date()):Promise<number>{
  const year=nearNewYear(now);
  if(!year||!rows.length)return 0;
  const session=await mongoose.startSession();
  let saved=0;
  try{
    await session.withTransaction(async()=>{
      saved=0;
      await acquireCenterLocks(rows.map(row=>studentLock(row.id)),session);
      const classes=(await CenterClassGroup.find({academicYear:year-1}).select(FIELDS).session(session).lean<Group[]>()).filter(group=>place(group)).map(group=>group._id);
      for(const {id,stays} of rows){
        const written=await CenterStudent.updateOne({_id:id,classGroup:{$in:classes},status:RUNNING,$nor:[{'newYear.year':year,'newYear.stays':stays}]},
          {$set:{newYear:{year,stays}}},{session,timestamps:false});
        if(!written.modifiedCount)continue;
        saved++;
        await CenterActivityLog.create([{actor,action:'student.newyear.answer',target:id,after:{year,stays}}],{session});
      }
    });
  }finally{await session.endSession()}
  return saved;
}
