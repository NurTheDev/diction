'use client';
import {useTranslations} from 'next-intl';
import {Link} from '@/i18n/navigation';
import {NOT_INTERESTED_REASON_MAX,NOT_INTERESTED_REASON_MIN} from '@/lib/leads/lead-handoff';

/** What a hand-picked status still needs while a trial runs: a reason to close it, or the Admit form. */
export function TrialStatusHelp({lead,running,status}:{lead:string;running?:boolean;status:string}){
  const t=useTranslations('leads');
  if(!running)return null;
  if(status==='admitted')return <p className="notice-box" data-trial-use-admit>{t('useAdmit')} <Link href={`/admin/students?new=1&lead=${lead}`}>{t('admitNow')} →</Link></p>;
  if(status!=='not_interested')return null;
  return <input className="admin-input" name="note" required minLength={NOT_INTERESTED_REASON_MIN} maxLength={NOT_INTERESTED_REASON_MAX}
    placeholder={t('handoffReason')} aria-label={t('handoffReason')} data-trial-reason/>;
}
