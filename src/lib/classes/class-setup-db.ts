import mongoose from 'mongoose';
import bn from '@/messages/bn.json';
import en from '@/messages/en.json';
import {acquireCenterLocks} from '@/lib/center/import-locks';
import {dhakaCalendar} from '@/lib/center/month-status';
import {CenterActivityLog,CenterClassGroup,CenterSettings} from '@/models/CenterRecords';
import {User} from '@/models/User';
import {CLASS_PLACES,classKeyOf,cohortOf,namesClash,placeOf,type ClassPlace} from './class-catalog';
import {lastYearShifts,standardKeys,yearCohorts} from './class-setup';
import {CLASS_SHIFT_KEYS,shiftKeyOfWord} from './class-shared';
import {classShiftWords} from './shift-words';

/** Both names of one offered class, from the catalogs, whichever language the operator reads. */
export function setupName(key:string):{bn:string;en:string}{
  const exam=/^(ssc|hsc)/.exec(key)?.[1];
  if(exam){
    const word=exam==='ssc'?'sscModelTest':'hscModelTest';
    return {bn:bn.leads.classBatches[word],en:en.leads.classBatches[word]};
  }
  const at=Number(key.slice(1))-1;
  return {bn:bn.classAdmin.levels[at],en:en.classAdmin.levels[at]};
}

/** The level is what a class is recognised by, so an exam batch keeps its year there and never in its name. */
export const setupLevel=(key:string):string=>/^(ssc|hsc)-/.test(key)?key.toUpperCase().replace('-',' '):setupName(key).en;

type SetupRow={key:string;fee:number|null;shifts?:string[];shift?:string};
type StoredClass={_id:unknown;name:{bn:string;en:string};level:string;shift?:string;shifts?:string[];active?:boolean;academicYear:number};

/** Create the rows whose students have no class in `groups` yet. */
async function createMissing(input:{year:number;shifts:string[];shift:string;rows:SetupRow[]},taken:Set<string|null>,
  actorId:unknown,session:mongoose.ClientSession):Promise<number>{
  let added=0;
  for(const row of input.rows){
    const cohort=cohortOf(row.key,input.year);
    if(taken.has(cohort))continue;
    taken.add(cohort);added++;
    const name=setupName(row.key),shift=row.shift??input.shift,shifts=row.shifts??input.shifts;
    const [created]=await CenterClassGroup.create([{name,level:setupLevel(row.key),shift,shifts,
      academicYear:input.year,active:true,monthlyFee:row.fee??0,feeFree:false,order:CLASS_PLACES.indexOf(row.key.split('-')[0] as ClassPlace)+1}],{session});
    await CenterActivityLog.create([{actor:actorId,action:'class.create',target:created._id,after:{name,academicYear:input.year,
      shift,shifts,monthlyFee:created.monthlyFee,feeFree:false}}],{session});
  }
  return added;
}
const asYearClass=(group:StoredClass)=>({id:String(group._id),name:group.name,level:group.level,year:group.academicYear,active:true});

/** Create the asked classes that the year does not have yet, in one transaction. Asking twice creates nothing twice. */
export async function setupClassYear(input:{year:number;shifts:string[];shift:string;rows:SetupRow[]},
  actorId:string):Promise<{added:number;already:number}>{
  await CenterClassGroup.init();
  const session=await mongoose.startSession();
  try{
    let added=0;
    await session.withTransaction(async()=>{
      await acquireCenterLocks([`class-year:${input.year}`],session);
      const groups=await CenterClassGroup.find({academicYear:input.year,active:true}).select('name level academicYear').session(session).lean<StoredClass[]>();
      added=await createMissing(input,yearCohorts(groups.map(asYearClass),input.year),actorId,session);
    });
    return {added,already:input.rows.length-added};
  }finally{await session.endSession()}
}

/** One class of a year that its students need: the closed one opens again, else a new one with the shifts of last year. */
export async function openClassAt(at:ClassPlace,year:number,actorId:string):Promise<void>{
  const there=(rows:StoredClass[])=>rows.filter(row=>placeOf({...asYearClass(row),year:row.academicYear})===at);
  const rows=await CenterClassGroup.find({academicYear:{$in:[year-1,year]}}).select('name level academicYear shift shifts active').sort({order:1,_id:1}).lean<StoredClass[]>();
  const own=there(rows.filter(row=>row.academicYear===year));
  if(own.some(row=>row.active))return;
  if(own[0]){
    await CenterClassGroup.updateOne({_id:own[0]._id,active:false},{$set:{active:true}});
    await CenterActivityLog.create({actor:actorId,action:'class.update',target:own[0]._id,after:{active:true}});
    return;
  }
  const last=there(rows.filter(row=>row.academicYear===year-1))[0],shifts=last?.shifts||[];
  await setupClassYear({year,shifts:[],shift:'',rows:[{key:at.startsWith('c')?at:`${at}-${year}`,fee:null,shifts,shift:last?.shift||''}]},actorId);
}

/** Who a change of the site itself is written under: the person looking, or the owner's own account. */
export async function yearActor(actorId?:string):Promise<unknown>{
  return actorId||(await User.findOne({role:{$in:['superadmin','admin']},active:true}).sort({role:-1,createdAt:1}).select('_id').lean<{_id:unknown}|null>())?._id;
}

/**
 * The classes nobody should have to type: Class 4-12 and the SSC and HSC batch of the running year, and
 * from December those of the next year, so the new-year move has somewhere to go.
 *
 * Each year is filled ONCE and remembered in the settings, so a class the owner closes or deletes stays
 * closed. The fee is never guessed: it stays "not set" until somebody writes it.
 */
export async function ensureClassYears(now:Date=new Date(),actorId?:string):Promise<number>{
  const today=dhakaCalendar(now),years=today.month===12?[today.year,today.year+1]:[today.year];
  const done=(await CenterSettings.findOne({key:'main'}).select('classYearsReady').lean<{classYearsReady?:number[]}|null>())?.classYearsReady||[];
  const missing=years.filter(year=>!done.includes(year));
  if(!missing.length)return 0;
  const actor=await yearActor(actorId);
  if(!actor)return 0;
  await CenterClassGroup.init();
  const words=await classShiftWords(),session=await mongoose.startSession();
  try{
    let added=0;
    await session.withTransaction(async()=>{
      added=0;
      for(const year of missing){
        await acquireCenterLocks([`class-year:${year}`],session);
        if(await CenterSettings.exists({key:'main',classYearsReady:year}).session(session))continue;
        // Closed and binned classes count too: somebody decided this center does not run them.
        // ($nin of nothing matches every row, and naming deletedAt keeps the bin filter away.)
        const all=await CenterClassGroup.find({academicYear:year,deletedAt:{$nin:[]}}).select('name level academicYear').session(session).lean<StoredClass[]>();
        const taken=yearCohorts(all.map(asYearClass),year);
        // A class whose two names disagree could be either one, so neither is added beside it.
        for(const group of all)if(namesClash(group.name))for(const word of [group.name.bn,group.name.en])taken.add(cohortOf(classKeyOf(word,now),year));
        const names=new Set(all.map(group=>group.name.bn));
        const last=await CenterClassGroup.find({academicYear:year-1,active:true}).select('name level academicYear shift shifts').session(session).lean<StoredClass[]>();
        const ran=lastYearShifts(last.map(group=>({...asYearClass(group),
          shifts:group.shifts?.length?group.shifts:[shiftKeyOfWord(String(group.shift||''),words)||''].filter(Boolean)})),year);
        const rows=standardKeys(year,today).filter(key=>!names.has(setupName(key).bn)).map(key=>{
          const shifts=CLASS_SHIFT_KEYS.filter(shift=>ran.get(key)?.has(shift));
          return {key,fee:null,shifts:[...shifts],shift:shifts.length?words[CLASS_SHIFT_KEYS.indexOf(shifts[0])]:''};
        });
        added+=await createMissing({year,shifts:[],shift:'',rows},taken,actor,session);
        await CenterSettings.updateOne({key:'main'},{$addToSet:{classYearsReady:year}},{upsert:true,session});
      }
    });
    return added;
  }finally{await session.endSession()}
}
