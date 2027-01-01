import {notFound} from 'next/navigation';
import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {getExamScope} from '@/lib/exams/exam-actor';
import {getFeaturePermission} from '@/lib/admin/guard';
import {dashboardDigits} from '@/lib/admin/digits';
import {examAdmissionRows,examAdmissionCount,currentExamMonth} from '@/lib/center/exam-admissions';
import {ExamFeePanel} from '@/components/admin/exams/exam-participants';
import {examOnlyClasses} from '@/lib/exams/exam-only-roster';

export const dynamic='force-dynamic';
/** One exam-only program ledger, reusable across exams. It never reads coaching fee history. */
export default async function ExamOnlyDirectory({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{page?:string;q?:string}>}){
  const [scope,reader,writer,sms,t]=await Promise.all([
    getExamScope(),getFeaturePermission('payments','read'),getFeaturePermission('payments','write'),getFeaturePermission('sms','write'),getTranslations('exams'),
  ]);
  if(!scope?.publish||!reader)notFound();
  const query=await searchParams;
  const search=String(query.q||'').trim().slice(0,80);
  const requestedPage=Number(query.page);
  const page=Number.isSafeInteger(requestedPage)&&requestedPage>0?Math.min(10000,requestedPage):1;
  const [rows,digits,total,classes]=await Promise.all([examAdmissionRows(undefined,page,search),dashboardDigits(scope.userId),examAdmissionCount(search),examOnlyClasses((await params).locale)]);
  const href=(n:number)=>`/admin/center-exams/exam-only?${new URLSearchParams({...(search?{q:search}:{}),page:String(n)})}`;
  return <div className="exam-only-directory">
    <div className="admin-heading"><div>
      <Link className="text-link" href="/admin/center-exams">← {t('detail.crumbExams')}</Link>
      <h1>{t('guest.directoryHeading')}</h1><p>{t('guest.directoryHelp')}</p>
    </div>{writer&&<Link className="button button-navy" href="/admin/center-exams/exam-only/new" data-exam-only-new-link>+ {t('guest.createStandalone')}</Link>}</div>
    <form className="admin-filters" method="get" data-exam-only-search>
      <label>{t('guest.find')}<input className="admin-input" name="q" defaultValue={search} maxLength={80}/></label>
      <button className="admin-mini-button">{t('guest.search')}</button>
    </form>
    <ExamFeePanel rows={rows} digits={digits} currentMonth={currentExamMonth()} canCollect={!!writer} canSms={!!sms} classes={classes} showDirectoryLink={false}/>
    <div className="admin-pagination">
      <span>{t('guest.pageCount',{page:String(page),pages:String(Math.max(1,Math.ceil(total/30)))})}</span>
      <div>{page>1&&<Link className="admin-mini-button" href={href(page-1)}>{t('previous')}</Link>}
        {page*30<total&&<Link className="admin-mini-button" href={href(page+1)}>{t('next')}</Link>}</div>
    </div>
  </div>;
}
