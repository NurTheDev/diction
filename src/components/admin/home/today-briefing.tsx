import {Link} from '@/i18n/navigation';
import {formatNumber,type Digits} from '@/lib/admin/format';
import {BRIEFING_LIMIT,type BriefingItem} from '@/lib/admin/briefing';
import {getTranslations} from 'next-intl/server';
import {AlarmClock,Ban,Banknote,CalendarDays,ChevronRight,CircleCheck,ClipboardCheck,ClipboardList,DatabaseBackup,ListChecks,Mail,Megaphone,MessageSquareHeart,MessageSquareWarning,NotebookPen,PenLine,PhoneCall,PhoneIncoming,PhoneMissed,Sparkles,TimerOff,TriangleAlert,UserX,Wallet,type LucideIcon} from 'lucide-react';

const ICONS:Record<string,LucideIcon>={
  leadsOverdue:PhoneMissed,tasksOverdue:AlarmClock,smsProblems:MessageSquareWarning,smsLow:Wallet,tasksBlocked:Ban,
  backup:DatabaseBackup,leadsToday:PhoneCall,absences:UserX,admissions:ClipboardList,tasksReported:ListChecks,
  marks:PenLine,messages:Mail,dues:Banknote,homework:NotebookPen,examsSoon:CalendarDays,fees:Wallet,
  callbacks:PhoneIncoming,rolls:ClipboardCheck,atRisk:TriangleAlert,jobs:TimerOff,voices:MessageSquareHeart,oldNotices:Megaphone,starter:Sparkles,
};

/**
 * Today's briefing: the ranked "do this next" list. The admin dashboard and the student and parent
 * homes share it; `namespace` holds that screen's sentences (title, allClear, more, open, tones, keys).
 */
export async function TodayBriefing({items,digits,namespace='adminRedesign.briefing',incomplete=false}:{items:BriefingItem[];digits:Digits;namespace?:string;/** A read failed: say so, instead of claiming that all is done. */incomplete?:boolean}){
  const t=await getTranslations(namespace);
  const row=(item:BriefingItem)=>{
    const Icon=ICONS[item.key]||ListChecks;
    return <li key={item.key} data-tone={item.tone} data-brief={item.key}>
      <Link href={item.href} className="brf-row">
        <span className="brf-icon" aria-hidden><Icon size={18}/></span>
        <span className="brf-text">{t(item.key,{count:formatNumber(item.count,digits),n:item.count})}</span>
        {item.tone==='info'?<span className="sr-only">{t('info')}</span>:<span className="brf-tag">{t(item.tone)}</span>}
        <ChevronRight className="brf-go" size={18} aria-label={t('open')}/>
      </Link>
    </li>;
  };
  const rest=items.slice(BRIEFING_LIMIT);
  return <section className="brf" aria-labelledby="brf-title" data-briefing>
    <div className="brf-head">
      <h2 id="brf-title">{t('title')}</h2>
      {items.length>0&&<span className="brf-count">{formatNumber(items.length,digits)}</span>}
    </div>
    {items.length?<>
      <ol className="brf-list">{items.slice(0,BRIEFING_LIMIT).map(row)}</ol>
      {rest.length>0&&<details className="brf-more"><summary>{t('more',{count:formatNumber(rest.length,digits),n:rest.length})}</summary><ol className="brf-list">{rest.map(row)}</ol></details>}
    </>:!incomplete&&<p className="brf-clear"><CircleCheck size={18} aria-hidden/>{t('allClear')}</p>}
    {incomplete&&<p className="morning-jobs-unknown" role="alert">{t('incomplete')}</p>}
  </section>;
}
