/**
 * R6 slice 2 — the Super Admin's backup door: `?format=json|xlsx`, or `?run=` for an automatic cloud copy. A backup is the one
 * file that holds every child's record and every taka the centre took, so the door is the narrowest
 * in the building: a super admin session, or a redirect away for anybody else — including staff, who
 * read the reports but do not carry the whole database out of it.
 *
 * A successful export is written down twice: `lastBackupAt` on the settings row, which is what the
 * monthly reminder on Overview counts from, and one `backup.export` line in the activity log, which
 * is what an owner reads a month from now when they ask who took a copy, and when.
 */
import {NextResponse} from 'next/server';
import mongoose from 'mongoose';
import {getAdmin} from '@/lib/admin/guard';
import {audit} from '@/lib/admin/helpers';
import {CenterSettings} from '@/models/CenterRecords';
import {collectBackup,backupSheets} from '@/lib/admin/backup';
import {XLSX_MIME,xlsxSheets} from '@/lib/reports/export';
import {backupStream} from '@/lib/cloud/backup';
import {CloudRun} from '@/models/CloudFile';
import {dhakaCalendar} from '@/lib/center/month-status';

export const dynamic='force-dynamic';
export const maxDuration=60;
/** Sent as a stream: the host refuses one whole answer above 4.5 MB. */
const streamed=(data:string|Uint8Array)=>new Blob([data as BlobPart]).stream();

export async function GET(request:Request,{params}:{params:Promise<{locale:string}>}){
  const {locale}=await params;
  const admin=await getAdmin();
  if(admin?.role!=='superadmin')return NextResponse.redirect(new URL(`/${locale}/admin`,request.url));
  const url=new URL(request.url);
  const cloudRun=url.searchParams.get('run');
  if(cloudRun){
    const [stream,run]=await Promise.all([backupStream(cloudRun),mongoose.isValidObjectId(cloudRun)?CloudRun.findById(cloudRun).lean():null]);
    if(!stream||!run)return NextResponse.redirect(new URL(`/${locale}/admin/backup`,request.url));
    await audit(admin.id,'backup.download',cloudRun);
    return new Response(stream,{headers:{'Content-Type':'application/gzip','Cache-Control':'private, no-store',
      'Content-Disposition':`attachment; filename="diction-full-backup-${run.startedAt.toISOString().slice(0,10)}.jsonl.gz"`}});
  }
  const format=url.searchParams.get('format')==='xlsx'?'xlsx':'json';
  const backup=await collectBackup();
  const now=new Date();
  await CenterSettings.updateOne({key:'main'},{$set:{lastBackupAt:now},$setOnInsert:{key:'main'}},{upsert:true,runValidators:true});
  await audit(admin.id,'backup.export',format);
  const today=dhakaCalendar(now);
  const stamp=`${today.year}-${String(today.month).padStart(2,'0')}-${String(today.day).padStart(2,'0')}`;
  if(format==='xlsx'){
    return new NextResponse(streamed(xlsxSheets(backupSheets(backup.collections))),{headers:{
      'Content-Type':XLSX_MIME,
      'Content-Disposition':`attachment; filename="diction-backup-${stamp}.xlsx"`,
    }});
  }
  return new NextResponse(streamed(JSON.stringify(backup,null,2)),{headers:{
    'Content-Type':'application/json; charset=utf-8',
    'Content-Disposition':`attachment; filename="diction-backup-${stamp}.json"`,
  }});
}
