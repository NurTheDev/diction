import {ArrowRight, ClipboardList} from 'lucide-react';
import {Link} from '@/i18n/navigation';
import {getTranslations} from 'next-intl/server';
import {formatNumber,type Digits} from '@/lib/admin/format';
import {dhakaDay} from '@/lib/admin/today';
import {getFeaturePermission} from '@/lib/admin/guard';
import {dueFollowUpBoard,partitionDueCallingFamilies} from '@/lib/center/due-follow-ups';
import {CardRetry} from '@/components/admin/card-retry';
import {DueCallingCards} from './due-calling-cards';

/** Internal reminder only; no automatic family contact or balance is written here. */
export async function DueFollowUpNotice({digits,language}:{digits:Digits;language:'bn'|'en'}){
  const t=await getTranslations('dues.followUp');
  const now=new Date(),today=dhakaDay(now);
  const [board,writer]=await Promise.all([dueFollowUpBoard(now).catch(()=>null),getFeaturePermission('payments','write')]);
  if(!board)return <section className="ov-panel" role="alert">{t('failed')} <CardRetry label={t('retry')}/></section>;
  const {callable,needsPhone}=partitionDueCallingFamilies(board.families);
  const metrics=[
    {key:'new' as const,value:board.newCount,label:t('metricNew')},
    {key:'today' as const,value:board.today,label:t('metricToday')},
    {key:'overdue' as const,value:board.overdue,label:t('metricOverdue')},
  ];
  return <section className="ov-panel due-followup-notice" data-due-followup-board aria-labelledby="due-followup-title">
    <div className="ov-panel-head due-followup-head">
      <h2 id="due-followup-title"><span className="due-followup-icon" aria-hidden="true"><ClipboardList size={18}/></span>{t('boardTitle')}</h2>
      <Link className="ov-link" href="/admin/students/dues">{t('allDues')} <ArrowRight size={15} aria-hidden="true"/></Link>
    </div>
    <div className="due-followup-layout">
      <div className="due-followup-summary">
        <p className="due-followup-total">{t('queueTotal',{count:formatNumber(board.rows.length,digits)})}</p>
        <div className="due-followup-metrics" data-due-followup-count>
          {metrics.map(metric=><div className="due-followup-metric" data-tone={metric.key} key={metric.key}>
            <span className="due-followup-metric-dot" aria-hidden="true"/>
            <span>{metric.label}</span>
            <strong>{formatNumber(metric.value,digits)}</strong>
          </div>)}
        </div>
        <p className="due-followup-help">{t('boardHelp')}</p>
      </div>
      <div className="due-followup-work">
        {board.rows.length?<>
          <DueCallingCards families={callable} limit={4} digits={digits}
            language={language} today={today} canWrite={!!writer}/>
          {!callable.length&&<p className="due-followup-help">{t('noCallable')}</p>}
          <div className="due-followup-footer">
            {callable.length>4&&<span>{t('moreCount',{count:formatNumber(callable.length-4,digits)})}</span>}
            {needsPhone.length>0&&<Link href="/admin/students/dues?followUp=due#due-phone-correction" className="due-followup-view" data-due-phone-correction-link>
              {t('phoneCorrectionLink',{count:formatNumber(needsPhone.length,digits)})}
            </Link>}
            <Link href="/admin/students/dues?followUp=due" className="due-followup-view">{t('viewDue')} <ArrowRight size={15} aria-hidden="true"/></Link>
          </div>
        </>:<div className="due-followup-empty"><p>{t('noneScheduled')}</p><Link href="/admin/students/dues" className="due-followup-view">{t('allDues')} <ArrowRight size={15} aria-hidden="true"/></Link></div>}
      </div>
    </div>
  </section>;
}
