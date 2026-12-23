import {getLocale,getTranslations} from 'next-intl/server';
import {dashboardDigits} from '@/lib/admin/digits';
import {formatMonth,formatNumber} from '@/lib/admin/format';
import {PortalHero} from '@/components/portal/learner';
import {familyBriefingData} from '@/lib/portal/family-briefing';

/** The fees page of a student or parent: the centre's monthly-fee dues of the signed-in student or the parent's children, from the same ledger as the office statement. */
export async function FamilyDues({user}:{user:{id:string;role:string;name:string}}){
  const locale=await getLocale();
  const [data,f,t,c,digits]=await Promise.all([
    familyBriefingData(user,locale).catch(()=>null),
    getTranslations('fees'),getTranslations('portalBriefing'),getTranslations('common'),dashboardDigits(user.id),
  ]);
  const language=locale==='en'?'en':'bn';
  return <>
  <PortalHero title={f('title')} name={user.name} showAnchors={false}/>
  <section className="portal-area"><div className="wrap portal-container">
  {!data?.children.length?<p className="notice-box">{f('empty')}</p>:<section className="brf fam-dues" aria-labelledby="fam-dues-title" data-family-dues>
    <div className="brf-head"><h2 id="fam-dues-title">{t('duesTitle')}</h2></div>
    <ul className="brf-list">{data.children.map(child=><li key={child.id} data-tone={child.outstanding>0?'warn':'info'}>
      <div className="brf-row fam-dues-row">
        <span className="brf-text"><strong>{child.name}</strong><small>{child.outstanding>0
          ?t('duesOwed',{amount:`${c('currency')}${formatNumber(child.outstanding,digits)}`,months:child.dueMonths.map(m=>formatMonth(m,digits,language)).join(', ')})
          :t('duesClear')}</small></span>
      </div>
    </li>)}</ul>
    <p className="fam-dues-hint">{t('duesHint')}</p>
  </section>}
  </div></section>
  </>;
}
