import mongoose from 'mongoose';
import bn from '@/messages/bn.json';
import en from '@/messages/en.json';
import {formatNumber} from '@/lib/admin/format';
import {acquireCenterLocks} from '@/lib/center/import-locks';
import {CenterActivityLog,CenterClassGroup} from '@/models/CenterRecords';
import {cohortOf} from './class-catalog';
import {setupKeys,yearCohorts} from './class-setup';

/** Both names of one offered class, from the catalogs, whichever language the operator reads. */
export function setupName(key:string):{bn:string;en:string}{
  const [,exam,year]=/^(ssc|hsc)-(\d+)$/.exec(key)||[];
  if(exam){
    const word=exam==='ssc'?'classSsc':'classHsc';
    return {bn:`${bn.leads[word]} ${formatNumber(Number(year),'bn')}`,en:`${en.leads[word]} ${year}`};
  }
  const at=Number(key.slice(1))-1;
  return {bn:bn.classAdmin.levels[at],en:en.classAdmin.levels[at]};
}

/** Create the asked classes that the year does not have yet, in one transaction. Asking twice creates nothing twice. */
export async function setupClassYear(input:{year:number;shifts:string[];shift:string;rows:{key:string;fee:number|null}[]},
  actorId:string):Promise<{added:number;already:number}>{
  await CenterClassGroup.init();
  const session=await mongoose.startSession(),order=setupKeys(input.year);
  try{
    let added=0;
    await session.withTransaction(async()=>{
      added=0;
      await acquireCenterLocks([`class-year:${input.year}`],session);
      const groups=await CenterClassGroup.find({academicYear:input.year,active:true}).select('name level').session(session)
        .lean<{_id:unknown;name:{bn:string;en:string};level:string}[]>();
      const taken=yearCohorts(groups.map(group=>({id:String(group._id),name:group.name,level:group.level,year:input.year,active:true})),input.year);
      for(const row of input.rows){
        const cohort=cohortOf(row.key,input.year);
        if(taken.has(cohort))continue;
        taken.add(cohort);added++;
        const name=setupName(row.key);
        const [created]=await CenterClassGroup.create([{name,level:name.en,shift:input.shift,shifts:input.shifts,
          academicYear:input.year,active:true,monthlyFee:row.fee??0,feeFree:false,order:order.indexOf(row.key)+1}],{session});
        await CenterActivityLog.create([{actor:actorId,action:'class.create',target:created._id,after:{name,academicYear:input.year,
          shift:input.shift,shifts:input.shifts,monthlyFee:created.monthlyFee,feeFree:false}}],{session});
      }
    });
    return {added,already:input.rows.length-added};
  }finally{await session.endSession()}
}
