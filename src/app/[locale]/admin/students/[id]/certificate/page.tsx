import mongoose from 'mongoose';
import {notFound} from 'next/navigation';
import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {requireFeaturePage} from '@/lib/admin/guard';
import {dashboardDigits} from '@/lib/admin/digits';
import {formatDate,formatDigits} from '@/lib/admin/format';
import {getPublicSettings} from '@/lib/content/settings';
import {dhakaCalendar} from '@/lib/center/month-status';
import {CenterClassGroup,CenterStudent} from '@/models/CenterRecords';
import {CenterPrintButton} from '@/components/admin/center-print-button';

export const dynamic='force-dynamic';

type Name={bn:string;en?:string};

/**
 * #14 · A printable completion certificate (A4 landscape) for a student's current class and session.
 * Nothing is stored: it is a print view of the record, signed by hand. Same guard as the profile;
 * a removed student gets none.
 */
export default async function StudentCertificate({params}:{params:Promise<{locale:string;id:string}>}){
  const admin=await requireFeaturePage('students');
  const {locale,id}=await params;
  if(!mongoose.isValidObjectId(id))notFound();
  const student=await CenterStudent.findOne({_id:id,status:{$ne:'removed'}})
    .select('studentId name classGroup').lean<{studentId:string;name:Name;classGroup?:unknown}|null>();
  if(!student)notFound();
  const lang=locale==='en'?'en':'bn';
  const [t,site,digits,group]=await Promise.all([
    getTranslations('center.certificate'),getPublicSettings(lang),dashboardDigits(admin.id),
    student.classGroup?CenterClassGroup.findById(student.classGroup).select('name academicYear').lean<{name:Name;academicYear:number}|null>():null,
  ]);
  const pick=(n?:Name|null)=>(lang==='en'&&n?.en)||n?.bn||'';
  const today=dhakaCalendar(new Date());
  const issued=`${today.year}-${String(today.month).padStart(2,'0')}-${String(today.day).padStart(2,'0')}`;
  return <div className="cert-page">
    <header className="id-card-actions">
      <Link href={`/admin/students/${id}`} className="admin-mini-button">{t('back')}</Link>
      <CenterPrintButton/>
    </header>
    <article className="cert" data-certificate>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={site.logoUrl} alt="" className="cert-logo"/>
      <p className="cert-centre">{site.name}</p>
      <h1>{t('title')}</h1>
      <p>{t('presented')}</p>
      <p className="cert-name">{pick(student.name)}</p>
      <p>{t('body',{className:group?pick(group.name):'—',year:group?formatDigits(String(group.academicYear),digits):'—'})}</p>
      <div className="cert-foot">
        <div><span>{formatDate(issued,digits,lang)}</span><small>{t('date')}</small></div>
        <div><span>{formatDigits(student.studentId,digits)}</span><small>{t('studentId')}</small></div>
        <div><span className="cert-sign"/><small>{t('signature')}</small></div>
      </div>
    </article>
  </div>;
}
