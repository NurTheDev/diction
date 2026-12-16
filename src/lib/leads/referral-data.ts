import 'server-only';
import {connectDB} from '@/lib/db';
import {Lead} from '@/models/Lead';
import {CenterStudent} from '@/models/CenterRecords';
import {referralSummary,type ReferralLead} from './referral';

type Name={bn:string;en?:string};

/** #24 · every referrer with their referral and conversion counts, named when the key matches a student. */
export async function referralReport(locale:string){
  await connectDB();
  const leads=await Lead.find({referredBy:{$nin:['',null]}}).select('referredBy status admission student').limit(5000).lean<ReferralLead[]>();
  const rows=referralSummary(leads);
  const keys=rows.map(r=>r.referrer);
  const students=keys.length?await CenterStudent.find({$or:[{studentId:{$in:keys}},{guardianPhone:{$in:keys}},{studentPhone:{$in:keys}}]})
    .select('studentId name guardianPhone studentPhone').lean<{studentId?:string;name:Name;guardianPhone?:string;studentPhone?:string}[]>():[];
  const nameOf=(key:string)=>{
    const s=students.find(x=>x.studentId===key||x.guardianPhone===key||x.studentPhone===key);
    return s?((locale==='en'&&s.name.en)||s.name.bn):'';
  };
  return rows.map(r=>({...r,name:nameOf(r.referrer)}));
}
