import {randomUUID} from 'node:crypto';
import mongoose from 'mongoose';
import {notFound,redirect} from 'next/navigation';
import {NextIntlClientProvider} from 'next-intl';
import {getMessages,getTranslations} from 'next-intl/server';
import {pickedMessages} from '@/i18n/client-namespaces';
import {Link} from '@/i18n/navigation';
import {getPortalUser} from '@/lib/portal-guard';
import {teacherClassGroups} from '@/lib/exams/exam-scope';
import {teacherCan} from '@/lib/portal/teacher-record-access';
import {dhakaCalendar} from '@/lib/center/month-status';
import {loadSmsTemplates,loadSmsSettings} from '@/lib/center/sms-send';
import {CenterStudent,CenterPayment,CenterSmsLog,CenterClassGroup} from '@/models/CenterRecords';
import {TeacherContactForm,TeacherPaymentForm} from '@/components/portal/teacher-record-forms';
import SmsDialogTrigger from '@/components/admin/sms/sms-dialog-trigger';
export const dynamic='force-dynamic';
type StudentRow={_id:mongoose.Types.ObjectId;name:{bn:string;en?:string};studentId:string;classGroup:mongoose.Types.ObjectId;guardianName:string;guardianPhone:string;address:string;notes:string;revision:number};
export default async function TeacherRecords({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{student?:string;page?:string}>}){
  const [{locale},query]=await Promise.all([params,searchParams]);
  const en=locale==='en';
  const t=await getTranslations('teacherRecords');
  const user=await getPortalUser('teacher');
  if(!user)redirect(`/${locale}/login?callbackUrl=/${locale}/teacher/records`);
  const canStudents=teacherCan('students',user.featurePermissions),editStudents=teacherCan('students',user.featurePermissions,'write');
  const canPayments=teacherCan('payments',user.featurePermissions),editPayments=teacherCan('payments',user.featurePermissions,'write');
  const canSms=teacherCan('sms',user.featurePermissions),sendSms=teacherCan('sms',user.featurePermissions,'write');
  if(!canStudents&&!canPayments&&!canSms)redirect(`/${locale}/teacher`);
  const classes=await teacherClassGroups(user.id);
  const page=Math.max(1,Math.min(1000,Math.floor(Number(query.page)||1)));
  const filter={classGroup:{$in:classes},status:{$ne:'removed'}};
  const [total,rows,selected]=await Promise.all([
    CenterStudent.countDocuments(filter),
    CenterStudent.find(filter).select('name studentId classGroup').sort({'name.bn':1,_id:1}).skip((page-1)*20).limit(20).lean<StudentRow[]>(),
    query.student&&mongoose.isValidObjectId(query.student)?CenterStudent.findOne({...filter,_id:query.student}).select('name studentId classGroup guardianName guardianPhone address notes revision').lean<StudentRow>():Promise.resolve(null),
  ]);
  if(query.student&&!selected)notFound();
  const [payments,logs,groups]=await Promise.all([
    selected&&canPayments?CenterPayment.find({student:selected._id}).select('amount discount type academicYear month paidOn receiptNo status').sort({createdAt:-1}).limit(80).lean<{_id:unknown;amount:number;discount:number;type:string;academicYear:number;month:number;paidOn:string;receiptNo:string;status:string}[]>():Promise.resolve([]),
    selected&&canSms?CenterSmsLog.find({student:selected._id}).select('status templateKey createdAt').sort({createdAt:-1}).limit(12).lean<{_id:unknown;status:string;templateKey:string;createdAt:Date}[]>():Promise.resolve([]),
    CenterClassGroup.find({_id:{$in:classes}}).select('name').lean<{_id:unknown;name:{bn:string;en?:string}}[]>(),
  ]);
  const names=new Map(groups.map(group=>[String(group._id),(en?group.name.en:group.name.bn)||group.name.bn]));
  const today=dhakaCalendar(new Date()),date=`${today.year}-${String(today.month).padStart(2,'0')}-${String(today.day).padStart(2,'0')}`;
  const sms=selected&&sendSms?await Promise.all([loadSmsTemplates(),loadSmsSettings()]):null;
  const messages=pickedMessages(await getMessages(),['sms','common','teacherRecords']);
  const studentName=(s:StudentRow)=>(en?s.name.en:s.name.bn)||s.name.bn;
  return <NextIntlClientProvider messages={messages}><section className="portal-area"><div className="wrap portal-container tr-page">
    <div className="admin-heading"><div><span className="section-tag">{t('eyebrow')}</span><h1>{t('title')}</h1><p>{t('intro')}</p></div><Link className="admin-mini-button" href="/teacher">{t('home')}</Link></div>
    {canPayments&&<p><Link className="admin-mini-button" href="/teacher/monthly-unpaid">{t('monthlyUnpaid')}</Link></p>}
    <div className="tr-layout"><aside className="portal-card tr-list"><h2>{t('students')} · {total}</h2>{rows.map(s=><Link key={String(s._id)} className="tr-person" aria-current={selected&&String(s._id)===String(selected._id)?'page':undefined} href={`/teacher/records?student=${String(s._id)}&page=${page}`}><strong>{studentName(s)}</strong><small>{names.get(String(s.classGroup))||''} · {s.studentId}</small></Link>)}{!rows.length&&<p>{t('empty')}</p>}<div className="tr-pages">{page>1&&<Link href={`/teacher/records?page=${page-1}`}>{t('previous')}</Link>}{page*20<total&&<Link href={`/teacher/records?page=${page+1}`}>{t('next')}</Link>}</div></aside>
    <div className="tr-details">{selected?<>
      <section className="portal-card"><span className="section-tag">{names.get(String(selected.classGroup))||''}</span><h2>{studentName(selected)}</h2><p>{selected.studentId}</p>
        {canStudents&&<><p>{t('guardian')}: {selected.guardianName||'—'}</p><p>{t('phone')}: {selected.guardianPhone}</p><p>{t('address')}: {selected.address||'—'}</p><p>{t('notes')}: {selected.notes||'—'}</p></>}
        {editStudents&&<details><summary>{t('editContact')}</summary><TeacherContactForm key={String(selected._id)} en={en} student={{id:String(selected._id),revision:selected.revision||0,guardianName:selected.guardianName||'',guardianPhone:selected.guardianPhone||'',address:selected.address||'',notes:selected.notes||''}}/></details>}
        {sendSms&&sms&&<SmsDialogTrigger request={{source:'student',id:String(selected._id)}} templates={sms[0].filter(x=>x.key==='custom').map(x=>({key:x.key,name:x.name,body:x.body,active:x.active,edited:x.edited}))} institutePhone={sms[1].institutePhone} title={t('messageTitle')} label={t('sendSms')} defaultTemplateKey="custom" en={en}/>}
      </section>
      {canPayments&&<section className="portal-card"><h2>{t('payments')}</h2>{payments.length?<div className="tr-payments">{payments.map(row=><div key={String(row._id)}><strong>{row.paidOn} · {row.amount} {t('currency')}</strong><span>{row.academicYear}{row.month?` / ${row.month}`:''} · {row.receiptNo} · {row.status}</span></div>)}</div>:<p>{t('noPayments')}</p>}{editPayments&&<details><summary>{t('recordPayment')}</summary><TeacherPaymentForm key={String(selected._id)} id={String(selected._id)} en={en} year={today.year} today={date} initialRequestId={randomUUID()}/></details>}</section>}
      {canSms&&<section className="portal-card"><h2>{t('activity')}</h2>{logs.map(log=><p key={String(log._id)}>{log.createdAt.toLocaleDateString(en?'en-GB':'bn-BD')} · {log.templateKey} · {log.status}</p>)}{!logs.length&&<p>{t('noMessages')}</p>}</section>}
    </>:<section className="portal-card"><h2>{t('choose')}</h2><p>{t('chooseHint')}</p></section>}</div></div>
  </div></section></NextIntlClientProvider>;
}
