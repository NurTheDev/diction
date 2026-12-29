import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { VoiceAnswer } from '@/components/family/voice';
import { Pagination } from '@/components/admin/pagination';
import { Link } from '@/i18n/navigation';
import { dashboardDigits } from '@/lib/admin/digits';
import { formatDate, formatDigits, formatNumber } from '@/lib/admin/format';
import { getAdmin } from '@/lib/admin/guard';
import { pageNumber } from '@/lib/admin/helpers';
import { phoneContactLinks } from '@/lib/center/phone';
import { FamilyVoice } from '@/models/FamilyVoice';

export const dynamic = 'force-dynamic';
const PER_PAGE = 20;

/** What guardians wrote to the owner. Nobody else on the staff can open it, so a complaint about anybody is safe here. */
export default async function FamilyVoicePage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ view?: string; page?: string }> }) {
  const { locale } = await params, admin = await getAdmin(), query = await searchParams;
  if (admin?.role !== 'superadmin') redirect(`/${locale}/admin`);
  const language = locale === 'en' ? 'en' : 'bn', done = query.view === 'done', page = pageNumber(query.page);
  const [t, digits, rows, open, closed] = await Promise.all([getTranslations('familyVoice'), dashboardDigits(admin.id),
    FamilyVoice.find({ done }).sort({ createdAt: -1 }).skip((page - 1) * PER_PAGE).limit(PER_PAGE).lean(), FamilyVoice.countDocuments({ done: false }), FamilyVoice.countDocuments({ done: true })]);
  return <>
    <div className="admin-heading"><div><h1>{t('adminTitle')}</h1><p>{t('adminHelp')}</p></div></div>
    <nav className="wa-chips" aria-label={t('adminTitle')}>{([['', 'open', open], ['done', 'closed', closed]] as const).map(([view, key, count]) => <Link key={key} className="admin-mini-button" href={`/admin/family-voice${view ? `?view=${view}` : ''}`} aria-current={done === !!view ? 'page' : undefined}>{t(key)} ({formatNumber(count, digits)})</Link>)}</nav>
    <section className="admin-panel"><div className="admin-panel-body">
      {rows.length ? <ul className="voice-list" data-voices>{rows.map((row) => <li key={String(row._id)} data-voice={row.kind}>
        <small><b>{t(`kind.${row.kind}`)}</b> · {formatDate(row.createdAt, digits, language)} · {row.name || t('noNameShort')}{row.phone && ` · ${formatDigits(row.phone, digits)}`}</small><p>{row.text}</p>
        <VoiceAnswer id={String(row._id)} canReply={!!row.by} reply={row.reply} done={row.done} chat={phoneContactLinks(row.phone || '')?.whatsapp || ''} /></li>)}</ul> : <p className="admin-empty">{t(done ? 'noneClosed' : 'none')}</p>}
      <Pagination path="/admin/family-voice" page={page} totalPages={Math.ceil((done ? closed : open) / PER_PAGE)} query={done ? { view: 'done' } : {}} digits={digits} />
    </div></section>
  </>;
}
