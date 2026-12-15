import {Link} from '@/i18n/navigation';
import {getTranslations} from 'next-intl/server';
import {formatDate,formatDigits,formatNumber,type Digits} from '@/lib/admin/format';
import {getFeaturePermission} from '@/lib/admin/guard';
import {claimsForFamilies} from '@/lib/center/due-call-claims';
import {DueCallClaimControl} from './due-call-claim-control';
import {DueCallQueueRefresh} from './due-call-queue-refresh';
import type {DueFollowUpFamily} from '@/lib/center/due-follow-ups';
import {DueFollowUpControl} from './due-follow-up-control';
import {DueFamilyFollowUpControl} from './due-family-follow-up-control';

/** Reused by the Overview preview and the complete daily calling worklist. */
export async function DueCallingCards({families,digits,language,today,canWrite,limit}:{
  families:DueFollowUpFamily[];digits:Digits;language:'bn'|'en';today:string;canWrite:boolean;limit?:number;
}){
  const visible=limit?families.slice(0,limit):families;
  const [t,c,actor,claims]=await Promise.all([getTranslations('dues.followUp'),getTranslations('common'),
    canWrite?getFeaturePermission('payments','write'):Promise.resolve(null),claimsForFamilies(visible)]);
  return <>
          <DueCallQueueRefresh/>
          {visible.length>0&&<ul className="due-followup-list">{visible.map(family=>{
            if(family.members.length>1)return <li key={family.key} className="due-followup-family" data-due-family-card={family.members[0].id}>
              <div className="due-followup-family-head">
                <strong>{t('sharedNumber',{count:formatNumber(family.members.length,digits)})}</strong>
                <span className="due-followup-amount">{c('currency')}{formatNumber(family.total,digits)}</span>
              </div>
              <div className="due-followup-family-members">{family.members.map(member=><Link
                key={member.id} href={`/admin/students/dues${member.state==='scheduled'?'':'?followUp=due'}#due-student-${member.id}`}
                className="due-followup-family-person" id={`due-student-${member.id}`} data-due-followup-person={member.id}>
                <span className="due-followup-item-top"><strong>{member.name}</strong><span className="due-followup-amount">{c('currency')}{formatNumber(member.total,digits)}</span></span>
                <span className="due-followup-item-bottom"><span className="due-followup-id">{formatDigits(member.studentId,digits)}</span>
                  <span className="due-followup-state" data-tone={member.state}>{t(member.state==='new'&&!member.contact?'notContacted':`states.${member.state}`)}</span>
                </span>
                {member.contact&&<span className="due-followup-last" data-due-followup-last>
                  {t('lastContact',{date:formatDate(member.contact.at,digits,language)})} · {t(`outcomes.${member.contact.outcome}`)}
                </span>}
              </Link>)}</div>
              <DueCallClaimControl studentId={family.members[0].id} phone={family.guardianPhone} digits={digits}
                actorId={actor?.id||null} actorName={actor?.name||''} claim={claims.get(family.key)||null}>
                {canWrite&&<div className="due-followup-record"><DueFamilyFollowUpControl
                  members={family.members} phone={formatDigits(family.guardianPhone,digits)} digits={digits}
                  language={language} today={today}/></div>}
              </DueCallClaimControl>
            </li>;
            const row=family.members[0];
            return <li key={row.id} data-due-followup-card={row.id}>
              <Link href={`/admin/students/dues?followUp=due#due-student-${row.id}`} className="due-followup-item" id={`due-student-${row.id}`} data-due-followup-person={row.id}>
                <span className="due-followup-item-top"><strong>{row.name}</strong><span className="due-followup-amount">{c('currency')}{formatNumber(row.total,digits)}</span></span>
                <span className="due-followup-item-bottom"><span className="due-followup-id">{formatDigits(row.studentId,digits)}</span>
                  <span className="due-followup-state" data-tone={row.state}>{t(row.state==='new'&&!row.contact?'notContacted':`states.${row.state}`)}{row.nextDay&&<> · {formatDate(row.nextDay,digits,language)}</>}</span>
                </span>
                {row.contact&&<span className="due-followup-last" data-due-followup-last>
                  {t('lastContact',{date:formatDate(row.contact.at,digits,language)})} · {t(`outcomes.${row.contact.outcome}`)}
                </span>}
              </Link>
              <DueCallClaimControl studentId={row.id} phone={row.guardianPhone} digits={digits}
                actorId={actor?.id||null} actorName={actor?.name||''} claim={claims.get(family.key)||null}>
                {canWrite&&<div className="due-followup-record"><DueFollowUpControl
                  studentId={row.id} contact={row.contact} canWrite digits={digits} language={language}
                  today={today} variant="overview"/></div>}
              </DueCallClaimControl>
            </li>;
          })}</ul>}
  </>;
}
