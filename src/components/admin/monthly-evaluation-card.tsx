import {Link} from '@/i18n/navigation';
import {classShiftText} from '@/lib/classes/class-shared';
import {formatNumber,type Digits} from '@/lib/admin/format';
import {progressScope,currentMonth,todayDhaka,classList,roster} from '@/lib/progress/data';
import {readMonthlyCard,withMonthlyDeadline} from '@/lib/progress/monthly-card';
import {getLocale,getTranslations} from 'next-intl/server';
import {Suspense} from 'react';
import {CardRetry} from './card-retry';

// Above this many class-group entries, the card links to the full page instead of reporting partial totals.
const MAX_MONTHLY_ENTRIES=40;
// Bound the entire read, including scope and classList. In-flight roster queries cannot be cancelled.
const MONTHLY_READ_TIMEOUT_MS=8_000;
// Up to five existing roster() calls at once; do not launch the rest after one fails.
const MONTHLY_ROSTER_CONCURRENCY=5;
// The reporting window is Dhaka day 25 through day 5 of the next month (current-month data only).
const EMPHASIS_START_DAY=25,EMPHASIS_END_DAY=5;

export function MonthlyEvaluationCard({digits}:{digits:Digits}){
  return <Suspense fallback={<section className="ov-panel mec" aria-busy="true"><div className="mec-skeleton"/></section>}>
    <MonthlyEvaluationContent digits={digits}/>
  </Suspense>;
}

async function MonthlyEvaluationContent({digits}:{digits:Digits}){
  const [t,locale,classAdmin]=await Promise.all([getTranslations('adminRedesign.monthlyCard'),getLocale(),getTranslations('classAdmin')]);
  const started=Date.now();let entries:number|string='unknown';
  const all=<Link className="ov-link" href="/admin/students/progress">{t('viewAll')}</Link>;
  const month=currentMonth();
  let read:Awaited<ReturnType<typeof readMonthlyCard>>|null=null;
  let failed=false;
  try{
    read=await withMonthlyDeadline(async()=>{
      const scope=await progressScope();
      if(!scope||scope.role==='teacher')return null;
      return readMonthlyCard(scope,month,MAX_MONTHLY_ENTRIES,MONTHLY_ROSTER_CONCURRENCY,{classes:classList,students:roster},
        count=>{entries=count});
    },MONTHLY_READ_TIMEOUT_MS);
  }catch{failed=true}
  finally{
    if(process.env.DASHBOARD_TIMING_LOG==='1')console.info(`Dashboard monthly evaluation: entries=${entries}, elapsedMs=${Date.now()-started}, outcome=${failed?'error':read?.kind||'hidden'}`);
  }
  const day=Number(todayDhaka().slice(-2));
  const emphasized=day>=EMPHASIS_START_DAY||day<=EMPHASIS_END_DAY;
  const complete=read?.kind==='totals'&&read.published===read.total;
  const hasTotals=read?.kind==='totals';
  return <section className="ov-panel mec" data-monthly-evaluation data-tone={emphasized&&hasTotals?(complete?'good':'warn'):'neutral'}>
    <div className="ov-panel-head"><h2>{t('title')}</h2>{all}</div>
    {failed||!read?<div className="mec-state" role="alert"><span>{t('error')}</span><CardRetry label={t('retry')}/></div>:
    read.kind==='limit'?null:
    read.kind==='empty'?<p className="mec-state">{t('empty')}</p>:
    <>
      <div className="mec-summary"><strong>{formatNumber(read.published,digits)} / {formatNumber(read.total,digits)} {t('published')}</strong>
        {emphasized&&complete&&<span className="mec-done">{t('allPublished')}</span>}</div>
      <progress max={read.total} value={read.published} aria-label={t('published')} className="mec-progress"/>
      <div className="mec-chips"><span>{t('draftCount',{count:formatNumber(read.draft,digits)})}</span><span>{t('notStartedCount',{count:formatNumber(read.notStarted,digits)})}</span></div>
      {read.pending.length>0&&<ul className="mec-list">{read.pending.map(entry=><li key={entry.id}>
        <span>{(locale==='en'?entry.name.en||entry.name.bn:entry.name.bn||entry.name.en)} · {formatNumber(entry.year,digits)}{entry.shift ? ` · ${classShiftText({shift:entry.shift},{morning:classAdmin('shiftMorning'),day:classAdmin('shiftDay'),evening:classAdmin('shiftEvening')})}` : ''}</span>
        <Link className="admin-mini-button" href={`/admin/students/progress?class=${encodeURIComponent(entry.id)}&month=${month}`}>
          {t('pendingCount',{count:formatNumber(entry.count,digits)})}</Link>
      </li>)}</ul>}
    </>}
  </section>;
}
