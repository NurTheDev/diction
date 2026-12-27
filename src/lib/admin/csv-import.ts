import 'server-only';
import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import mongoose from 'mongoose';
import {Lead} from '@/models/Lead';
import {CenterClassGroup,CenterStudent} from '@/models/CenterRecords';
import {TeacherCandidate} from '@/models/TeacherCandidate';
import {TeacherContent} from '@/models/PublicContent';
import {User} from '@/models/User';
import {familyKeyFromPhones} from '@/lib/leads/vocab';
import {audit} from '@/lib/admin/helpers';
import {importColumns,parseImport,type ImportKind,type ImportIssue,type ParsedImportRow} from './csv-import-format';

type Planned=ParsedImportRow&{action:'create'|'update';id?:string;revision?:string};
const models={visitors:Lead,students:CenterStudent,classes:CenterClassGroup,candidates:TeacherCandidate,faculty:TeacherContent};
const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
const secret=()=>{if(!process.env.NEXTAUTH_SECRET)throw Error('unavailable');return process.env.NEXTAUTH_SECRET};
const signature=(text:string)=>createHmac('sha256',secret()).update(text).digest('hex');
const error=(field:string,code:ImportIssue['code']):ImportIssue=>({field,code});

/** One plan for preview and commit: the server recomputes this from the same file at both steps. */
export async function inspectCsv(kind:ImportKind,source:string):Promise<Planned[]>{
  const rows=parseImport(kind,source);
  const model=models[kind] as unknown as mongoose.Model<Record<string,unknown>>;
  const targets=new Set<string>();
  const incomingPhones=new Set<string>();
  const planned:Planned[]=[];
  for(const row of rows){
    let found:Record<string,unknown>|null=null;
    if(kind==='classes'&&!mongoose.isValidObjectId(row.identity)){
      // A missing Class ID uses the exact existing name/year/shift. If several historical
      // classes match, refuse the row rather than picking one silently.
      const matches=await model.find({'name.bn':row.patch['name.bn'],academicYear:row.patch.academicYear,shift:row.patch.shift||''})
        .setOptions({recycleAny:true} as never).limit(2).lean<Record<string,unknown>[]>();
      if(matches.length>1)row.issues.push(error('Class ID','conflict'));
      found=matches[0]||null;
    }else{
      const key=kind==='visitors'?'leadId':kind==='students'?'studentId':kind==='candidates'?'candidateId':kind==='faculty'?'slug':'_id';
      if(row.identity && (kind!=='classes'||mongoose.isValidObjectId(row.identity)))
        found=await model.findOne({[key]:row.identity}).setOptions({recycleAny:true} as never).lean<Record<string,unknown>>();
    }
    if(found?.deletedAt)row.issues.push(error(importColumns[kind][0],'deleted'));
    if(kind==='visitors'&&found?.trialProgram&&!found.student&&['admitted','not_interested'].includes(String(row.patch.status||'')))row.issues.push(error('Status','conflict'));
    if(kind==='visitors'||kind==='candidates'){
      const phones=(row.patch.phones||[]) as {normalized:string;whatsapp?:boolean}[];
      // The sheet has no WhatsApp column, so a mark made in the app stays on its number.
      for(const phone of phones)if((found?.phones as {normalized:string;whatsapp?:boolean}[]|undefined)?.some(old=>old.whatsapp&&old.normalized===phone.normalized))phone.whatsapp=true;
      const normalized=phones.map(phone=>phone.normalized);
      if(normalized.some(phone=>incomingPhones.has(phone)))row.issues.push(error('Phone numbers','conflict'));
      for(const phone of normalized)incomingPhones.add(phone);
      if(normalized.length){
        const holder=await model.findOne({'phones.normalized':{$in:normalized},...(found?{_id:{$ne:found._id}}:{})})
          .select('_id').lean<{_id:unknown}|null>();
        if(holder)row.issues.push(error('Phone numbers','conflict'));
      }
      if(kind==='visitors'&&!found)row.patch.familyKey=familyKeyFromPhones(normalized);
    }
    if(found && targets.has(String(found._id)))row.issues.push(error('CSV','duplicate'));
    if(found)targets.add(String(found._id));
    if(kind==='students'){
      const classId=String(row.patch.classGroup||'');
      const group=mongoose.isValidObjectId(classId)?await CenterClassGroup.findOne({_id:classId,...(found?{}:{active:true})}).select('monthlyFee feeFree name').lean<{monthlyFee:number;feeFree?:boolean;name?:{bn:string;en:string}}|null>():null;
      if(!group)row.issues.push(error('Class ID','notFound'));
      if(found){
        if(classId!==String(found.classGroup))row.issues.push(error('Class ID','conflict'));
        if(row.patch.startMonth){const a=row.patch.startMonth as {year:number;month:number},b=found.startMonth as {year:number;month:number};if(a.year!==b?.year||a.month!==b?.month)row.issues.push(error('Start month','conflict'))}
        if(row.patch.monthlyFee!==undefined)row.issues.push(error('Monthly fee','conflict'));
        // A portal-linked contact change also changes login identity: use the profile editor.
        if(found.portalAccount && ((row.patch.email&&row.patch.email!==found.email)||(row.patch.studentPhone&&row.patch.studentPhone!==found.studentPhone)))row.issues.push(error('Email','conflict'));
        if(row.patch.email&&row.patch.email!==found.email&&await User.exists({email:row.patch.email}))row.issues.push(error('Email','conflict'));
      }else{
        if(!row.patch.startMonth)row.issues.push(error('Start month','required'));
        // The class's advertised fee is a fallback; this is an initial history entry, not a payment.
        if(group&&row.patch.startMonth){
          const amount=row.patch.monthlyFee??group.monthlyFee??0;
          if(!amount&&!group.feeFree)row.issues.push(error('Monthly fee','required'));
          row.patch.feeHistory=[{effectiveFrom:row.patch.startMonth,amount}];
          row.patch.classHistory=[{classGroup:classId,name:group.name||{bn:'',en:''},effectiveFrom:row.patch.startMonth}];
        }
        if(row.patch.email&&await User.exists({email:row.patch.email}))row.issues.push(error('Email','conflict'));
      }
      delete row.patch.monthlyFee;
      if(found){delete row.patch.classGroup;delete row.patch.startMonth}
    }
    if(kind==='classes'){
      if(!found&&mongoose.isValidObjectId(row.identity))row.issues.push(error('Class ID','notFound'));
      if(!found&&(!row.patch['name.bn']||row.patch.academicYear===undefined))row.issues.push(error('CSV','required'));
    }
    if(kind==='visitors'&&!found&&!row.patch.date)row.issues.push(error('Visit date','required'));
    if(kind==='candidates'&&!found&&!row.patch.receivedDate)row.issues.push(error('Received date','required'));
    if(kind==='faculty'&&!found){
      if(!row.patch['name.en']||!row.patch['qualification.bn']||!row.patch['qualification.en'])row.issues.push(error('CSV','required'));
    }
    if(!row.issues.length){
      const candidate=found?model.hydrate(found):new model();
      for(const [key,value] of Object.entries(row.patch))candidate.set(key,value);
      if(candidate.validateSync())row.issues.push(error('CSV','invalid'));
    }
    planned.push({...row,action:found?'update':'create',id:found?String(found._id):undefined,revision:found?.updatedAt?new Date(found.updatedAt as string).toISOString():undefined});
  }
  return planned;
}
function fingerprint(fileHash:string,actor:string,kind:ImportKind,plan:Planned[]):string{
  return digest(JSON.stringify({fileHash,actor,kind,plan}));
}
export function previewToken(fileHash:string,actor:string,kind:ImportKind,plan:Planned[]):string{
  const expiry=Date.now()+10*60*1000;
  const value=`${expiry}.${fingerprint(fileHash,actor,kind,plan)}`;
  return `${value}.${signature(value)}`;
}
export function checkPreviewToken(token:string,fileHash:string,actor:string,kind:ImportKind,plan:Planned[]):boolean{
  const [expiry,hash,mac,extra]=token.split('.');
  if(extra||!/^\d{13}$/.test(expiry||'')||Number(expiry)<Date.now()||Number(expiry)>Date.now()+11*60*1000||hash!==fingerprint(fileHash,actor,kind,plan)||!mac||!/^[a-f0-9]{64}$/.test(mac))return false;
  const expected=Buffer.from(signature(`${expiry}.${hash}`),'hex');
  return timingSafeEqual(expected,Buffer.from(mac,'hex'));
}
export function fileHash(text:string):string{return digest(text)}
export async function commitCsv(kind:ImportKind,plan:Planned[],actor:string):Promise<{created:number;updated:number}>{
  if(plan.some(row=>row.issues.length))throw Error('invalid');
  const model=models[kind] as unknown as mongoose.Model<Record<string,unknown>>;
  // No password, portal account, timeline, fee adjustment, or image asset fields can arrive in a patch.
  const session=await mongoose.startSession();
  try{
    await session.withTransaction(async()=>{
      for(const row of plan){
        if(row.action==='update'){
          const doc=await model.findById(row.id).session(session);
          if(!doc||String(doc.get('updatedAt')||'')!==String(new Date(row.revision||''))||doc.get('deletedAt'))throw Error('changed');
          for(const [key,value] of Object.entries(row.patch))doc.set(key,value);
          if(kind==='students')doc.set('revision',Number(doc.get('revision')||0)+1);
          if(kind==='visitors'&&doc.get('status')==='do_not_contact')doc.set('doNotContact',true);
          await doc.save({session});
        }else{
          const data={...row.patch};
          if(kind==='visitors'||kind==='candidates'){data.createdBy=new mongoose.Types.ObjectId(actor);data.importSource='CSV import'}
          // Student login provisioning stays in the existing one-time credential flow.
          // CSV creates a centre record, never a hidden login or a shared password.
          await new model(data).save({session});
        }
      }
    });
    await audit(actor,'data.csv-import',`${kind}:created:${plan.filter(row=>row.action==='create').length}:updated:${plan.filter(row=>row.action==='update').length}`);
    return {created:plan.filter(row=>row.action==='create').length,updated:plan.filter(row=>row.action==='update').length};
  }finally{await session.endSession()}
}
