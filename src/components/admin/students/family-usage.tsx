'use client';
import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { KeyRound, MessageCircle } from 'lucide-react';
import { renewUnusedLogin } from '@/actions/accounts';
import { makeFamilyLogins } from '@/actions/center-students';
import { phoneContactLinks } from '@/lib/center/phone';
import type { UsageState } from '@/lib/family/usage-states';
import { LoginSlip, type Slip } from './family-logins';

/** What one family needs next: a login, the same login with a password again, or how to turn the notifications on. */
export function UsageAction({ student, name, phone, state, origin }: { student: string; name: string; phone: string; state: UsageState; origin: string }) {
  const t = useTranslations('familyUsage'), [slip, setSlip] = useState<Slip | null>(null), [failed, setFailed] = useState(false), [sent, setSent] = useState(false), [busy, start] = useTransition();
  if (slip) return <LoginSlip slip={slip} loginUrl={`${origin}/login`} />;
  const chat = phoneContactLinks(phone)?.whatsapp;
  if (state === 'using') return null;
  if (state === 'noPush') return chat ? <a className="admin-mini-button" href={`${chat}?text=${encodeURIComponent(t('pushMessage', { link: `${origin}/parent` }))}`} target="_blank" rel="noreferrer" data-sent={sent} onClick={() => setSent(true)} data-usage-push>
    <MessageCircle size={16} aria-hidden="true" />{t(sent ? 'opened' : 'sendHow')}</a> : null;
  return <><button type="button" className="admin-mini-button" disabled={busy} data-usage-login={state} onClick={() => start(async () => {
    const login = state === 'never' ? await renewUnusedLogin(phone).catch(() => null) : (await makeFamilyLogins([student], 'guardian').catch(() => []))[0]?.login || null;
    setFailed(!login); if (login) setSlip({ id: student, who: 'guardian', name, phone, value: login.value, password: login.password }); })}>
    <KeyRound size={16} aria-hidden="true" />{t(state === 'never' ? 'again' : 'make')}</button>{failed && <small className="leave-bad" role="alert">{t('failed')}</small>}</>;
}
