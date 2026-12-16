import mongoose from 'mongoose';
import {notFound} from 'next/navigation';
import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {requireFeaturePage} from '@/lib/admin/guard';
import {dashboardDigits} from '@/lib/admin/digits';
import {formatDigits} from '@/lib/admin/format';
import {getPublicSettings} from '@/lib/content/settings';
import {CenterClassGroup,CenterStudent} from '@/models/CenterRecords';
import {CenterPrintButton} from '@/components/admin/center-print-button';

export const dynamic='force-dynamic';

type Name={bn:string;en?:string};

/**
 * #12 · A printable student ID card (no QR; the owner did not approve a QR package). The student ID is
 * printed large: the front desk types it into the record search to find the child. Same guard as the
 * student profile; a removed student has no card.
 */
export default async function StudentIdCard({params}:{params:Promise<{locale:string;id:string}>}){
  const admin=await requireFeaturePage('students');
  const {locale,id}=await params;
  if(!mongoose.isValidObjectId(id))notFound();
  const student=await CenterStudent.findOne({_id:id,status:{$ne:'removed'}})
    .select('studentId name roll classGroup guardianPhone photo')
    .lean<{studentId:string;name:Name;roll?:string;classGroup?:unknown;guardianPhone?:string;photo?:string}|null>();
  if(!student)notFound();
  const lang=locale==='en'?'en':'bn';
  const [t,site,digits,group]=await Promise.all([
    getTranslations('center.idCard'),getPublicSettings(lang),dashboardDigits(admin.id),
    student.classGroup?CenterClassGroup.findById(student.classGroup).select('name academicYear').lean<{name:Name;academicYear:number}|null>():null,
  ]);
  const pick=(n?:Name|null)=>(lang==='en'&&n?.en)||n?.bn||'';
  const rows:[string,string][]=[
    [t('class'),group?`${pick(group.name)} · ${formatDigits(String(group.academicYear),digits)}`:'—'],
    [t('roll'),student.roll?formatDigits(student.roll,digits):'—'],
    [t('guardianPhone'),student.guardianPhone?formatDigits(student.guardianPhone,digits):'—'],
  ];
  return <div className="id-card-page">
    <header className="id-card-actions">
      <Link href={`/admin/students/${id}`} className="admin-mini-button">{t('back')}</Link>
      <CenterPrintButton/>
    </header>
    <article className="id-card" data-id-card>
      <div className="id-card-head">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={site.logoUrl} alt="" className="id-card-logo"/>
        <div><strong>{site.name}</strong><span>{t('title')}</span></div>
      </div>
      <div className="id-card-body">
        {student.photo
          // eslint-disable-next-line @next/next/no-img-element
          ?<img src={student.photo} alt={pick(student.name)} className="id-card-photo"/>
          :<div className="id-card-photo id-card-initial" aria-hidden="true">{Array.from(pick(student.name).trim())[0]??''}</div>}
        <div className="id-card-info">
          <h1>{pick(student.name)}</h1>
          <p className="id-card-code" data-id-card-code>{student.studentId}</p>
          <dl>{rows.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        </div>
      </div>
      <p className="id-card-foot">{site.address}</p>
    </article>
  </div>;
}
