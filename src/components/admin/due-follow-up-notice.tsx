import {ArrowRight, ClipboardList, Phone} from 'lucide-react';
import {Link} from '@/i18n/navigation';
import {getTranslations} from 'next-intl/server';
import {formatDate,formatDigits,formatNumber,type Digits} from '@/lib/admin/format';
import {dhakaDay} from '@/lib/admin/today';
import {getFeaturePermission} from '@/lib/admin/guard';
import {phoneContactLinks} from '@/lib/center/phone';
import {dueFollowUpBoard} from '@/lib/center/due-follow-ups';
import {CardRetry} from './card-retry';
import {DueFollowUpControl} from './due-follow-up-control';
import {DueFamilyFollowUpControl} from './due-family-follow-up-control';

/** Internal reminder only; no automatic family contact or balance is written here. */
export async function DueFollowUpNotice({digits,language}:{digits:Digits;language:'bn'|'en'}){
  const [t,c,listT]=await Promise.all([getTranslations('dues.followUp'),getTranslations('common'),getTranslations('dues.list')]);
  const now=new Date(),today=dhakaDay(now);
  const [board,writer]=await Promise.all([dueFollowUpBoard(now).catch(()=>null),getFeaturePermission('payments','write')]);
  if(!board)return <section className="ov-panel" role="alert">{t('failed')} <CardRetry label={t('retry')}/></section>;
  const phoneLine=(phone:string)=>{
    const links=phoneContactLinks(phone);
    return <div className="due-followup-contact">
      <span className="due-followup-phone" data-due-followup-phone><Phone size={13} aria-hidden="true"/>{phone?formatDigits(phone,digits):listT('noPhone')}</span>
      {links&&<span className="due-followup-contact-actions">
        <a href={links.tel} data-due-followup-call>{listT('call')}</a>
        <a href={links.whatsapp} target="_blank" rel="noopener noreferrer" data-due-followup-wa>{listT('whatsapp')}</a>
      </span>}
    </div>;
  };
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
          <ul className="due-followup-list">{board.families.slice(0,4).map(family=>{
            if(family.members.length>1)return <li key={family.key} className="due-followup-family" data-due-family-card={family.members[0].id}>
              <div className="due-followup-family-head">
                <strong>{t('sharedNumber',{count:formatNumber(family.members.length,digits)})}</strong>
                <span className="due-followup-amount">{c('currency')}{formatNumber(family.total,digits)}</span>
              </div>
              <div className="due-followup-family-members">{family.members.map(member=><Link
                key={member.id} href={`/admin/students/dues${member.state==='scheduled'?'':'?followUp=due'}#due-student-${member.id}`}
                className="due-followup-family-person" data-due-followup-person={member.id}>
                <span className="due-followup-item-top"><strong>{member.name}</strong><span className="due-followup-amount">{c('currency')}{formatNumber(member.total,digits)}</span></span>
                <span className="due-followup-item-bottom"><span className="due-followup-id">{formatDigits(member.studentId,digits)}</span>
                  <span className="due-followup-state" data-tone={member.state}>{t(member.state==='new'?'notContacted':`states.${member.state}`)}</span>
                </span>
                {member.contact&&<span className="due-followup-last" data-due-followup-last>
                  {t('lastContact',{date:formatDate(member.contact.at,digits,language)})} · {t(`outcomes.${member.contact.outcome}`)}
                </span>}
              </Link>)}</div>
              {phoneLine(family.guardianPhone)}
              {writer&&<div className="due-followup-record"><DueFamilyFollowUpControl
                members={family.members} phone={formatDigits(family.guardianPhone,digits)} digits={digits}
                language={language} today={today}/></div>}
            </li>;
            const row=family.members[0];
            return <li key={row.id} data-due-followup-card={row.id}>
              <Link href={`/admin/students/dues?followUp=due#due-student-${row.id}`} className="due-followup-item">
                <span className="due-followup-item-top"><strong>{row.name}</strong><span className="due-followup-amount">{c('currency')}{formatNumber(row.total,digits)}</span></span>
                <span className="due-followup-item-bottom"><span className="due-followup-id">{formatDigits(row.studentId,digits)}</span>
                  <span className="due-followup-state" data-tone={row.state}>{t(row.state==='new'?'notContacted':`states.${row.state}`)}{row.nextDay&&<> · {formatDate(row.nextDay,digits,language)}</>}</span>
                </span>
                {row.contact&&<span className="due-followup-last" data-due-followup-last>
                  {t('lastContact',{date:formatDate(row.contact.at,digits,language)})} · {t(`outcomes.${row.contact.outcome}`)}
                </span>}
              </Link>
              {phoneLine(row.guardianPhone)}
              {writer&&<div className="due-followup-record"><DueFollowUpControl
                studentId={row.id} contact={row.contact} canWrite digits={digits} language={language}
                today={today} variant="overview"/></div>}
            </li>;
          })}</ul>
          <div className="due-followup-footer">
            {board.families.length>4&&<span>{t('moreCount',{count:formatNumber(board.families.length-4,digits)})}</span>}
            <Link href="/admin/students/dues?followUp=due" className="due-followup-view">{t('viewDue')} <ArrowRight size={15} aria-hidden="true"/></Link>
          </div>
        </>:<div className="due-followup-empty"><p>{t('noneScheduled')}</p><Link href="/admin/students/dues" className="due-followup-view">{t('allDues')} <ArrowRight size={15} aria-hidden="true"/></Link></div>}
      </div>
    </div>
  </section>;
}
