import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { VoiceForm } from '@/components/family/voice';
import { PortalHero } from '@/components/portal/learner';
import { pickedMessages } from '@/i18n/client-namespaces';
import { formatDate } from '@/lib/admin/format';
import { getPortalUser } from '@/lib/portal-guard';
import { FamilyVoice } from '@/models/FamilyVoice';

export const metadata: Metadata = { robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** A guardian writes to the owner, with or without a name, and reads the answers to what they signed. */
export default async function Suggest({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params, user = await getPortalUser('parent'), language = locale === 'en' ? 'en' : 'bn';
  if (!user) redirect(`/${locale}/login?callbackUrl=/${locale}/parent/suggest`);
  const [t, mine] = await Promise.all([getTranslations('familyVoice'), FamilyVoice.find({ by: user.id }).sort({ createdAt: -1 }).limit(30).lean()]);
  return <><PortalHero title={t('title')} name={user.name} />
    <section className="portal-area"><div className="wrap portal-container">
      <section className="portal-card portal-wide"><p>{t('help')}</p>
        <NextIntlClientProvider messages={pickedMessages(await getMessages(), ['familyVoice'])}><VoiceForm /></NextIntlClientProvider></section>
      {mine.length > 0 && <section className="portal-card portal-wide"><h2>{t('mine')}</h2><ul className="voice-list">{mine.map((row) => <li key={String(row._id)}>
        <small>{t(`kind.${row.kind}`)} · {formatDate(row.createdAt, language, language)}</small><p>{row.text}</p>
        {row.reply ? <blockquote><strong>{t('ownerReply')}</strong> {row.reply}</blockquote> : <small>{t(row.done ? 'read' : 'waiting')}</small>}</li>)}</ul></section>}
    </div></section></>;
}
