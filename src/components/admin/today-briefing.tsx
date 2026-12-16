import {Link} from '@/i18n/navigation';
import {formatNumber,type Digits} from '@/lib/admin/format';
import {BRIEFING_LIMIT,type BriefingItem} from '@/lib/admin/briefing';
import {getTranslations} from 'next-intl/server';
import {ArrowRight,CircleCheck} from 'lucide-react';

/** Today's briefing: the ranked "do this next" list at the top of the dashboard. */
export async function TodayBriefing({items,digits}:{items:BriefingItem[];digits:Digits}){
  const t=await getTranslations('adminRedesign.briefing');
  const row=(item:BriefingItem)=><li key={item.key} data-tone={item.tone}>
    <Link href={item.href} className="brf-row">
      <span className="brf-dot" aria-hidden/>
      <span className="brf-text"><small>{t(item.tone)}</small>{t(item.key,{count:formatNumber(item.count,digits),n:item.count})}</span>
      <span className="brf-go"><span className="sr-only">{t('open')}</span><ArrowRight size={16} aria-hidden/></span>
    </Link>
  </li>;
  const rest=items.slice(BRIEFING_LIMIT);
  return <section className="ov-panel brf" aria-labelledby="brf-title" data-briefing>
    <div className="ov-panel-head"><div><h2 id="brf-title">{t('title')}</h2><p>{t('hint')}</p></div></div>
    {items.length?<>
      <ol className="brf-list">{items.slice(0,BRIEFING_LIMIT).map(row)}</ol>
      {rest.length>0&&<details className="brf-more"><summary>{t('more',{count:formatNumber(rest.length,digits),n:rest.length})}</summary><ol className="brf-list">{rest.map(row)}</ol></details>}
    </>:<p className="brf-clear"><CircleCheck size={18} aria-hidden/>{t('allClear')}</p>}
  </section>;
}
