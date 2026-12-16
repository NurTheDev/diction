import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { ShieldAlert } from 'lucide-react';
import { getCurrentUser } from '@/lib/current-user';
import { ChangePasswordForm } from '@/components/forms/change-password-form';
import { TwoFactorPanel, type TwoFactorLabels } from '@/components/account/two-factor-panel';
import { getMessages } from 'next-intl/server';
import { twoFactorRoles } from '@/schemas/auth';
import { User } from '@/models/User';

export const metadata: Metadata = { robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function Security({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ forced?: string; next?: string }>;
}) {
  const { locale } = await params;
  const query = await searchParams;
  const user = await getCurrentUser();
  if (!user) redirect(`/${locale}/login?callbackUrl=/${locale}/account/security`);
  const forced = user.mustChangePassword || query.forced === '1';
  const t = await getTranslations('recovery');
  /* Roadmap #39: office accounts may add a second step; portal logins are not offered it. */
  const office = (twoFactorRoles as readonly string[]).includes(user.role);
  const twoFactorOn = office ? !!(await User.findById(user.id).select('twoFactor.enabled').lean())?.twoFactor?.enabled : false;
  const twoFactorLabels = office ? ((await getMessages()) as { twoFactor: TwoFactorLabels }).twoFactor : null;
  return (
    <section className="plain wrap">
      <div className="login-box">
        {forced && (
          <div className="notice-box forced-password-notice" role="status" data-forced-password>
            <ShieldAlert size={18} aria-hidden="true" />
            <div>
              <strong>{t('forcedTitle')}</strong>
              <p>{t('forcedDesc')}</p>
            </div>
          </div>
        )}
        <h1>{forced ? t('forcedTitle') : t('changeTitle')}</h1>
        <p>{t('changeDesc')}</p>
        <ChangePasswordForm />
        {twoFactorLabels && !forced && <TwoFactorPanel enabled={twoFactorOn} labels={twoFactorLabels} />}
      </div>
    </section>
  );
}
