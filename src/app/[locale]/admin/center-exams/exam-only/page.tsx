import {notFound} from 'next/navigation';
import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {getExamScope} from '@/lib/exams/exam-actor';
import {getFeaturePermission} from '@/lib/admin/guard';
import {dashboardDigits} from '@/lib/admin/digits';
import {examAdmissionRows,currentExamMonth} from '@/lib/center/exam-admissions';
import {ExamFeePanel} from '@/components/admin/exam-participants';

export const dynamic='force-dynamic';
/** One exam-only program ledger, reusable across exams. It never reads coaching fee history. */
export default async function ExamOnlyDirectory(){
  const [scope,reader,writer,sms,t]=await Promise.all([
    getExamScope(),getFeaturePermission('payments','read'),getFeaturePermission('payments','write'),getFeaturePermission('sms','write'),getTranslations('exams'),
  ]);
  if(!scope?.publish||!reader)notFound();
  const [rows,digits]=await Promise.all([examAdmissionRows(),dashboardDigits(scope.userId)]);
  return <>
    <div className="admin-heading"><div>
      <Link className="text-link" href="/admin/center-exams">← {t('detail.crumbExams')}</Link>
      <h1>{t('guest.directory')}</h1><p>{t('guest.directoryHelp')}</p>
    </div></div>
    <ExamFeePanel rows={rows} digits={digits} currentMonth={currentExamMonth()} canCollect={!!writer} canSms={!!sms}/>
  </>;
}
