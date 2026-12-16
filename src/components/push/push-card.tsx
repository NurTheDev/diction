import { getTranslations } from 'next-intl/server';
import { pushConfigured } from '@/lib/push/send';
import { PushToggle } from './push-toggle';

/** The portal's notification switch; renders nothing until the VAPID keys are set. */
export async function PushCard({ locale, audience }: { locale: string; audience: 'parent' | 'student' | 'teacher' | 'office' }) {
  if (!pushConfigured()) return null;
  const t = await getTranslations('push');
  return <PushToggle publicKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!} locale={locale} labels={{
    title: t('title'), help: t(`help.${audience}`), turnOn: t('turnOn'), turnOff: t('turnOff'), working: t('working'),
    enabled: t('enabled'), denied: t('denied'), unsupported: t('unsupported'), failed: t('failed'),
  }} />;
}
