import 'server-only';
import {unstable_cache} from 'next/cache';
import mongoose from 'mongoose';
import {connectDB} from '@/lib/db';

/**
 * Public content for the front page, read once in five minutes instead of at every visit. Saving content calls
 * `revalidatePath('/bn')`, which drops it at once; only the routine and the clock wait for the five minutes.
 * The readers answer with built-in content when the database is away, and that answer must never be kept.
 */
export async function cachedRead<T>(name:string,locale:string,read:()=>Promise<T>):Promise<T>{
  // Test apps share one build and write to the database directly.
  if(process.env.CENTER_DATA_MODE==='test'||process.env.NODE_ENV!=='production')return read();
  const live=()=>{if(mongoose.connection.readyState!==1)throw Error('DATABASE_AWAY')};
  try{
    return await unstable_cache(async()=>{await connectDB();live();const found=await read();live();return found},
      [name,locale,process.env.VERCEL_GIT_COMMIT_SHA||''],{revalidate:300})();
  }catch{return read()}
}
