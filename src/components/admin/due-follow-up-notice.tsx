import {ArrowRight, ClipboardList} from 'lucide-react';
import {Link} from '@/i18n/navigation';
import {getTranslations} from 'next-intl/server';
import {formatDate,formatNumber,type Digits} from '@/lib/admin/format';
import {dueFollowUpBoard} from '@/lib/center/due-follow-ups';
import {CardRetry} from './card-retry';

/** Internal reminder only; no automatic family contact or balance is written here. */
export async function DueFollowUpNotice({digits,language}:{digits:Digits;language:'bn'|'en'}){
  const [t,c]=await Promise.all([getTranslations('dues.followUp'),getTranslations('common')]);
  const board=await dueFollowUpBoard().catch(()=>null);
  if(!board)return <section className="ov-panel" role="alert">{t('failed')} <CardRetry label={t('retry')}/></section>;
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
          <ul className="due-followup-list">{board.rows.slice(0,4).map(row=><li key={row.id}>
            <Link href={`/admin/students/dues?followUp=due#due-student-${row.id}`} className="due-followup-item">
              <span className="due-followup-item-top"><strong>{row.name}</strong><span className="due-followup-amount">{c('currency')}{formatNumber(row.total,digits)}</span></span>
              <span className="due-followup-item-bottom"><span className="due-followup-id">{row.studentId}</span>
                <span className="due-followup-state" data-tone={row.state}>{t(row.state==='new'?'notContacted':`states.${row.state}`)}{row.nextDay&&<> · {formatDate(row.nextDay,digits,language)}</>}</span>
              </span>
            </Link>
          </li>)}</ul>
          <div className="due-followup-footer">
            {board.rows.length>4&&<span>{t('moreCount',{count:formatNumber(board.rows.length-4,digits)})}</span>}
            <Link href="/admin/students/dues?followUp=due" className="due-followup-view">{t('viewDue')} <ArrowRight size={15} aria-hidden="true"/></Link>
          </div>
        </>:<div className="due-followup-empty"><p>{t('noneScheduled')}</p><Link href="/admin/students/dues" className="due-followup-view">{t('allDues')} <ArrowRight size={15} aria-hidden="true"/></Link></div>}
      </div>
    </div>
  </section>;
}
