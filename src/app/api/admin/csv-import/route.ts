import {NextResponse} from 'next/server';
import {revalidatePath} from 'next/cache';
import {getAdmin} from '@/lib/admin/guard';
import {checkRateLimit} from '@/lib/rate-limit';
import {noStore,sameOrigin} from '@/lib/practice-security';
import {importKinds,type ImportKind} from '@/lib/admin/csv-import-format';
import {checkPreviewToken,commitCsv,fileHash,inspectCsv,previewToken} from '@/lib/admin/csv-import';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;
const reply=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:noStore});

export async function POST(request:Request){
  const user=await getAdmin();
  if(!user)return reply({ok:false,error:'unauthorized'},403);
  if(!sameOrigin(request))return reply({ok:false,error:'forbidden'},403);
  if(Number(request.headers.get('content-length')||0)>1_150_000)return reply({ok:false,error:'size'},413);
  if(!await checkRateLimit(`csv-import:${user.id}`,30))return reply({ok:false,error:'rate'},429);
  try{
    const form=await request.formData();
    const kind=String(form.get('kind')||'');
    const mode=String(form.get('mode')||'');
    const file=form.get('file');
    if(!importKinds.includes(kind as ImportKind)||!['preview','commit'].includes(mode)||!(file instanceof File)||!file.name.toLowerCase().endsWith('.csv')||!file.size||file.size>1024*1024)return reply({ok:false,error:'file'},400);
    let text:string;
    try{text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())}
    catch{return reply({ok:false,error:'file'},400)}
    const rows=await inspectCsv(kind as ImportKind,text);
    const valid=rows.every(row=>row.issues.length===0);
    const summary={created:rows.filter(row=>row.action==='create'&&!row.issues.length).length,updated:rows.filter(row=>row.action==='update'&&!row.issues.length).length,invalid:rows.filter(row=>row.issues.length).length};
    if(mode==='preview')return reply({ok:true,rows:rows.map(row=>({row:row.row,identity:row.identity,action:row.action,issues:row.issues})),summary,
      token:valid?previewToken(fileHash(text),user.id,kind as ImportKind,rows):null});
    if(!valid)return reply({ok:false,error:'invalid'},409);
    if(form.get('confirm')!=='YES'||!checkPreviewToken(String(form.get('token')||''),fileHash(text),user.id,kind as ImportKind,rows))return reply({ok:false,error:'changed'},409);
    const result=await commitCsv(kind as ImportKind,rows,user.id);
    for(const lang of ['bn','en'])for(const path of ['/admin/students','/admin/classes','/admin/leads','/admin/teacher-cvs','/admin/faculty','/admin/exports'])revalidatePath(`/${lang}${path}`);
    return reply({ok:true,...result});
  }catch(error){
    const message=(error as Error)?.message||'';
    if(['size','headers','rows','invalid'].includes(message))return reply({ok:false,error:message},400);
    if(message==='changed')return reply({ok:false,error:message},409);
    // Duplicate-key races, stale records or schema refusals abort the whole batch.
    console.error('CSV import unavailable');
    return reply({ok:false,error:'unavailable'},503);
  }
}
