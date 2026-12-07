import { getTranslations } from 'next-intl/server';
import { PortalHero } from '@/components/portal/learner';
import { Link } from '@/i18n/navigation';
import { dashboardDigits } from '@/lib/admin/digits';
import { portalHistory } from '@/lib/progress/data';
import { ProgressReports } from './report';
export async function ProgressPortal({ user, locale, student, base }:{
  user:{id: string; role: string; name: string}; locale: string; student?: string; base: string }) {
  const t = await getTranslations('progress');
  const digits = await dashboardDigits(user.id);
  const { linked, selected, reports } = await portalHistory(user, student);
  return <><PortalHero title={t('title')} name={user.name} showAnchors={false}/><section className="portal-area"><div className="wrap portal-container">
    <div className="portal-card portal-wide"><h2>{t('title')}</h2><p>{t('publishedOnly')}</p>
      {!selected && <p className="portal-empty">{t('linkedNone')}</p>}
      {selected && <p>{selected.name}</p>}
      {linked.length > 1 && <nav className="history-tabs" aria-label={t('student')}>{linked.map(item => <Link key={item.id} href={`${base}?student=${item.id}`} aria-current={selected?.id === item.id ? 'page' : undefined}>{item.name}</Link>)}</nav>}
    </div>
    {selected && <ProgressReports reports={reports} name={selected.name} locale={locale} digits={digits}/>}
  </div></section></>;
}
