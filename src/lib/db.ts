import mongoose from 'mongoose';
import {serverEnv} from './env';
import {databaseName} from './center/data-mode';
const globalForDb=globalThis as typeof globalThis & {mongooseCache?:{conn:typeof mongoose|null,promise:Promise<typeof mongoose>|null,dbName?:string}};
const cache=globalForDb.mongooseCache ??= {conn:null,promise:null};
/* Mongoose keeps the first Model.init() result forever, so one failed index check (e.g. a network blip
   while the server starts) made every later index gate fail until a restart — "Save" on the account form
   said "duplicates" with none in the data. Retry once instead of replaying a stale failure. */
const initPatch=globalThis as typeof globalThis & {dictionInitRetry?:boolean};
if(!initPatch.dictionInitRetry){
  initPatch.dictionInitRetry=true;
  const init=mongoose.Model.init;
  mongoose.Model.init=function(this:{$init?:unknown}){
    const again=()=>{this.$init=undefined;return init.call(this as never)};
    return init.call(this as never).catch(()=>again().catch((error:unknown)=>{this.$init=undefined;throw error}));
  } as typeof init;
}
export async function connectDB(){const dbName=databaseName();if(cache.dbName&&cache.dbName!==dbName)throw Error('Database mode changed; restart the server');if(cache.conn)return cache.conn; const {MONGODB_URI}=serverEnv();cache.dbName=dbName; cache.promise ??= mongoose.connect(MONGODB_URI,{dbName,bufferCommands:false,maxPoolSize:5}); try{cache.conn=await cache.promise;return cache.conn;}catch(error){cache.promise=null;throw error;}}
