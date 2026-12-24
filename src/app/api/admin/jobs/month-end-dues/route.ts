import {NextResponse} from 'next/server';
import {cronAuthorized} from '@/lib/admin/cron';
import {recordJob} from '@/lib/admin/job-runs';
import {connectDB} from '@/lib/db';
import {captureMonthEndDues} from '@/lib/center/month-end-snapshot';
export const dynamic='force-dynamic';
export const maxDuration=60;
/** Dedicated cron only; late runs do not pretend to be historical month-end records. */
export async function GET(request:Request){
 if(!cronAuthorized(request.headers.get('authorization'),process.env.CRON_SECRET))return NextResponse.json({error:'unauthorized'},{status:401});
 return recordJob('monthEnd',async()=>{try{await connectDB();return NextResponse.json(await captureMonthEndDues());}
 catch(error){console.error('Month-end dues capture failed',error);return NextResponse.json({error:'capture_failed'},{status:503})}});
}
