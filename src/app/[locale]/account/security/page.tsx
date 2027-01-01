import '@/app/globals.css';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { ShieldAlert } from 'lucide-react';
import { getCurrentUser } from '@/lib/current-user';
import { ChangePasswordForm } from '@/components/forms/change-password-form';
import { PushCard } from '@/components/push/push-card';
import { TwoFactorPanel, type TwoFactorLabels } from '@/components/account/two-factor-panel';
import { getMessages } from 'next-intl/server';
import { twoFactorRoles } from '@/schemas/auth';
import { User } from '@/models/User';
import { cookies } from 'next/headers';
import { LoginEvent } from '@/models/LoginEvent';
import { DEVICE_COOKIE, deviceHash, isDeviceId } from '@/lib/login-agent';
import { audit, formatDate } from '@/lib/admin/helpers';
import { signOut } from '@/lib/auth';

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
  /* Roadmap #40: the person's own recent sign-ins, and a way to end every session at once. */
  const signIns = await getTranslations('signIns');
  const cookieDevice = (await cookies()).get(DEVICE_COOKIE)?.value;
  const here = isDeviceId(cookieDevice) ? deviceHash(cookieDevice) : '';
  const recent = await LoginEvent.find({ user: user.id }).sort({ at: -1 }).limit(10).select('at agent ipPrefix device').lean();
  async function signOutEverywhere() {
    'use server';
    const current = await getCurrentUser();
    if (!current) return;
    await User.updateOne({ _id: current.id }, { $inc: { sessionVersion: 1 } });
    await audit(current.id, 'account.sign_out_all', current.id);
    await signOut({ redirectTo: `/${locale}/login` });
  }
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
        {/* Roadmap #41: office phones receive new-device and (super admins) unusual-activity alerts. */}
        {office && !forced && <PushCard locale={locale} audience="office" />}
        {!forced && (
          <section className="sign-ins" data-sign-ins>
            <h2>{signIns('title')}</h2>
            <p>{signIns('intro')}</p>
            {recent.length ? (
              <ul className="sign-ins-list">
                {recent.map((e) => (
                  <li key={String(e._id)}>
                    <strong>{e.agent}</strong>
                    {e.device === here && <span className="sign-ins-here">{signIns('thisDevice')}</span>}
                    <small><time dateTime={e.at.toISOString()}>{formatDate(e.at, locale)}</time>{e.ipPrefix ? ` · ${e.ipPrefix}` : ''}</small>
                  </li>
                ))}
              </ul>
            ) : <p className="sign-ins-empty">{signIns('empty')}</p>}
            <form action={signOutEverywhere} className="sign-ins-out">
              <p>{signIns('signOutAllHelp')}</p>
              <button className="button button-navy" data-sign-out-all>{signIns('signOutAll')}</button>
            </form>
          </section>
        )}
      </div>
    </section>
  );
}
