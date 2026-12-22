import {Link} from '@/i18n/navigation';
import {getLocale,getTranslations} from 'next-intl/server';
import {formatDate,formatNumber,type Digits} from '@/lib/admin/format';
import type {MorningResult} from '@/lib/admin/morning-jobs-data';
import {ArrowRight,CheckCircle2} from 'lucide-react';

/** The first work section of an existing home; each link still passes its destination's live guard. */
export async function MorningJobs({read,digits}: {read:Promise<MorningResult>;digits:Digits}){
 const [t,locale]=await Promise.all([getTranslations('morningJobs'),getLocale()]);
 const result=await read;
 return <section className="morning-jobs" data-morning-jobs aria-labelledby="morning-jobs-title">
  <div className="morning-jobs-head"><div><span className="section-tag">{t('eyebrow')}</span><h2 id="morning-jobs-title">{t('title')}</h2><p>{t('help')}</p></div><time dateTime={result.day}>{formatDate(result.day,digits,locale==='bn'?'bn':'en')}</time></div>
  {result.items.length?<ul className="morning-jobs-list">{result.items.map(item=><li key={item.key} data-morning-key={item.key}><Link href={item.href}><strong>{t(item.key,{count:formatNumber(item.count,digits)})}</strong><ArrowRight size={18} aria-hidden="true"/></Link></li>)}</ul>
   :!result.incomplete&&<p className="morning-jobs-clear"><CheckCircle2 size={18} aria-hidden="true"/>{t('clear')}</p>}
  {result.incomplete&&<p className="morning-jobs-unknown" role="alert">{t('unavailable')}</p>}
 </section>
}
