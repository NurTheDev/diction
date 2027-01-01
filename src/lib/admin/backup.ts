/**
 * The backup a person downloads: every collection of the database except counters and this site's own job notes.
 *
 * Nothing secret travels (password hashes, reset codes, two-step secrets, drive keys), because the file lives on
 * laptops and drives. Nothing is invented: rows go out as they are stored, ids as strings, dates as ISO, nested
 * shapes as JSON text inside a cell. Pictures and PDFs are named but not inside: they would make the file too big
 * to send, and the weekly cloud copy keeps them.
 */
import 'server-only';
import mongoose from 'mongoose';
import {FILE_COLLECTIONS,SKIP,stripSecrets} from '@/lib/cloud/backup-rules';
import {connectDB} from '@/lib/db';
import type {WorkbookSheet} from '@/lib/reports/export';

export type BackupCollection={name:string;rows:Record<string,unknown>[]};

/** Short names the file has always used. Every other collection keeps its database name. */
const NAMES:Record<string,string>={
  users:'users',centerstudents:'students',centerclassgroups:'classGroups',centerpayments:'payments',centercashbatches:'cashBatches',
  centerfeewaivers:'feeWaivers',centerexams:'exams',centerexamresults:'examResults',centergradingscales:'gradingScales',
  centersmstemplates:'smsTemplates',centersmsbatches:'smsBatches',centersmslogs:'smsLogs',centersettings:'settings',
  centeractivitylogs:'activityLogs',centerduesnapshots:'dueSnapshots',centerduefollowups:'dueFollowUps',
  centerprogresses:'progressReports',centerprogressobservations:'progressObservations',centerprogressmeetings:'progressMeetings',
  centerexamroutines:'examRoutines',
};

/** Ids and dates become text; stored bytes become a short note instead of thousands of letters. */
const plain=(value:unknown):unknown=>{
  if(value instanceof Uint8Array)return `[file, ${value.length} bytes, not in this copy]`;
  if(value instanceof Date)return value.toISOString();
  if(Array.isArray(value))return value.map(plain);
  if(!value||typeof value!=='object')return value;
  const bson=value as {_bsontype?:string;length?:()=>number};
  if(bson._bsontype==='Binary')return `[file, ${bson.length?.()??0} bytes, not in this copy]`;
  if(bson._bsontype)return JSON.parse(JSON.stringify(value));
  return Object.fromEntries(Object.entries(value).map(([key,child])=>[key,plain(child)]));
};

export async function collectBackup():Promise<{generatedAt:string;collections:BackupCollection[]}>{
  await connectDB();
  const db=mongoose.connection.db!;
  const order=Object.keys(NAMES);
  const stored=(await db.listCollections({type:'collection'},{nameOnly:true}).toArray()).map(row=>row.name)
    .filter(name=>!name.startsWith('system.')&&!SKIP.has(name)&&!order.includes(name)).sort();
  const collections:BackupCollection[]=[];
  for(const name of [...order,...stored]){
    const projection:Record<string,number>=(FILE_COLLECTIONS as readonly string[]).includes(name)?{data:0}:{};
    const rows:Record<string,unknown>[]=[];
    for await(const row of db.collection(name).find({},{projection}).sort({_id:1}))rows.push(plain(stripSecrets(name,row)) as Record<string,unknown>);
    collections.push({name:NAMES[name]||name,rows});
  }
  return {generatedAt:new Date().toISOString(),collections};
}

/** Excel refuses a cell above 32,767 characters, and then the whole workbook. The JSON file has the full text. */
const CELL_MAX=32_000;
const cut=(text:string)=>text.length>CELL_MAX?`${text.slice(0,CELL_MAX)}… [cut, see the JSON backup]`:text;
const cellOf=(value:unknown):string|number=>{
  if(typeof value==='number'&&Number.isFinite(value))return value;
  if(typeof value==='string')return cut(value);
  if(value===null||value===undefined)return '';
  if(typeof value==='boolean')return value?'true':'false';
  return cut(JSON.stringify(value));
};

/** One sheet per collection: the union of the rows' own keys becomes the header, in first-seen order. */
export function backupSheets(collections:BackupCollection[]):WorkbookSheet[]{
  return collections.map(collection=>{
    const header=[...new Set(collection.rows.flatMap(row=>Object.keys(row)))];
    return {
      name:collection.name,
      title:collection.name,
      header,
      rows:collection.rows.map(row=>header.map(key=>cellOf(row[key]))),
    };
  });
}
