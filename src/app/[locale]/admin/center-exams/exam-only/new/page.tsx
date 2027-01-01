import {notFound} from 'next/navigation';
import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {getExamScope} from '@/lib/exams/exam-actor';
import {getFeaturePermission} from '@/lib/admin/guard';
import {currentExamMonth} from '@/lib/center/exam-admissions';
import {ExamOnlyAdmissionForm} from '@/components/admin/exams/exam-only-admission-form';
import {examOnlyClasses} from '@/lib/exams/exam-only-roster';

export const dynamic='force-dynamic';

/** Create an exam-only admission before any exam exists; no coaching student or fee is created. */
export default async function NewExamOnlyAdmission({params}:{params:Promise<{locale:string}>}){
  const [scope,canRead,canWrite,t]=await Promise.all([
    getExamScope(),getFeaturePermission('payments','read'),getFeaturePermission('payments','write'),getTranslations('exams'),
  ]);
  if(!scope?.publish||!canRead||!canWrite)notFound();
  const classes=await examOnlyClasses((await params).locale);
  return <div className="exam-workspace" data-exam-only-new>
    <div className="admin-heading"><div>
      <Link className="text-link" href="/admin/center-exams/exam-only">← {t('guest.directory')}</Link>
      <h1>{t('guest.createStandalone')}</h1>
      <p>{t('guest.standaloneHelp')}</p>
    </div><Link className="admin-mini-button" href="/admin/center-exams">{t('detail.crumbExams')}</Link></div>
    <section className="admin-panel" data-exam-only-create-panel>
      <div className="admin-panel-head"><h2>{t('guest.admissionHeading')}</h2></div>
      <ExamOnlyAdmissionForm currentMonth={currentExamMonth()} classes={classes}/>
    </section>
  </div>;
}
