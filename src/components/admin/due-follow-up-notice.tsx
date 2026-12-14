import {Link} from '@/i18n/navigation';
import {getTranslations} from 'next-intl/server';
import {formatDate,formatNumber,type Digits} from '@/lib/admin/format';
import {dueFollowUpBoard} from '@/lib/center/due-follow-ups';
import {CardRetry} from './card-retry';

/** Internal reminder only; no automatic family contact or balance is written here. */
export async function DueFollowUpNotice({digits,language}:{digits:Digits;language:'bn'|'en'}){
  const t=await getTranslations('dues.followUp');
  const board=await dueFollowUpBoard().catch(()=>null);
  if(!board)return <section className="ov-panel" role="alert">{t('failed')} <CardRetry label={t('retry')}/></section>;
  return <section className="ov-panel due-followup-notice" data-due-followup-board>
    <div className="ov-panel-head"><h2>{t('boardTitle')}</h2><Link className="ov-link" href="/admin/students/dues">{t('allDues')}</Link></div>
    <p className="admin-help">{t('boardHelp')}</p>
    <p data-due-followup-count>{t('boardCount',{newCount:formatNumber(board.newCount,digits),today:formatNumber(board.today,digits),overdue:formatNumber(board.overdue,digits)})}</p>
    {board.rows.length?<><ul className="due-followup-list">{board.rows.slice(0,5).map(row=><li key={row.id}>
      <Link href={`/admin/students/dues?followUp=due#due-student-${row.id}`}>
        <strong>{row.name}</strong> {row.nextDay&&<span>{formatDate(row.nextDay,digits,language)}</span>}
      </Link>
      <span>{t(row.state==='new'?'notContacted':`states.${row.state}`)}</span>
    </li>)}</ul><Link href="/admin/students/dues?followUp=due" className="admin-mini-button">{t('viewDue')}</Link></>
      :<p className="admin-help">{t('noneScheduled')}</p>}
  </section>;
}
