import {NextResponse} from 'next/server';
import mongoose from 'mongoose';
import {connectDB} from '@/lib/db';

export const dynamic='force-dynamic';

/**
 * Uptime check for an outside monitor (e.g. UptimeRobot): 200 when the app answers and the database
 * replies to a ping, 503 otherwise. Public on purpose, so it says nothing beyond up/down.
 */
export async function GET(){
  try{
    await connectDB();
    await mongoose.connection.db!.command({ping:1});
    return NextResponse.json({ok:true},{headers:{'Cache-Control':'no-store'}});
  }catch{
    return NextResponse.json({ok:false},{status:503,headers:{'Cache-Control':'no-store'}});
  }
}
