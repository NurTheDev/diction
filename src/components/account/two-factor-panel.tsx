'use client';
import { useActionState, useState, useTransition } from 'react';
import { ShieldCheck } from 'lucide-react';
import { confirmTwoFactor, disableTwoFactor, startTwoFactor, type TwoFactorState } from '@/actions/two-factor';

export type TwoFactorLabels = Record<'title' | 'offIntro' | 'onIntro' | 'start' | 'step1' | 'openApp' | 'keyLabel' | 'step2' | 'code' | 'confirm' | 'wrong' | 'error' | 'enabledNow' | 'backupTitle' | 'backupHelp' | 'turnOff' | 'turnOffHelp' | 'disabledNow' | 'working', string>;

const grouped = (key: string) => key.replace(/(.{4})/g, '$1 ').trim();

/** Two-step sign-in for an office account: set up with a key (typed or opened in the app), confirmed by a code. */
export function TwoFactorPanel({ enabled, labels }: { enabled: boolean; labels: TwoFactorLabels }) {
  const [setup, setSetup] = useState<TwoFactorState | null>(null);
  const [starting, start] = useTransition();
  const [confirmed, confirm, confirming] = useActionState(confirmTwoFactor, { status: 'idle' });
  const [off, turnOff, turningOff] = useActionState(disableTwoFactor, { status: 'idle' });
  const on = (enabled || confirmed.status === 'enabled') && off.status !== 'disabled';
  const current = confirmed.status === 'wrong' ? confirmed : setup;

  return (
    <section className="two-factor" data-two-factor={on ? 'on' : 'off'}>
      <h2><ShieldCheck size={20} aria-hidden="true" /> {labels.title}</h2>
      {confirmed.status === 'enabled' && confirmed.backupCodes && (
        <div className="notice-box" role="status" data-backup-codes>
          <strong>{labels.enabledNow}</strong>
          <p>{labels.backupHelp}</p>
          <p className="two-factor-subtitle">{labels.backupTitle}</p>
          <ul className="two-factor-codes">{confirmed.backupCodes.map((c) => <li key={c}><code>{c}</code></li>)}</ul>
        </div>
      )}
      {off.status === 'disabled' && <p role="status" className="two-factor-ok">{labels.disabledNow}</p>}
      {on ? (
        <form action={turnOff} className="two-factor-form">
          <p>{labels.onIntro}</p>
          <label>{labels.turnOffHelp}
            <input className="admin-input" name="code" required inputMode="numeric" autoComplete="one-time-code" maxLength={20} />
          </label>
          {off.status === 'wrong' && <p role="alert" className="two-factor-error">{labels.wrong}</p>}
          {off.status === 'error' && <p role="alert" className="two-factor-error">{labels.error}</p>}
          <button className="button button-navy" disabled={turningOff}>{turningOff ? labels.working : labels.turnOff}</button>
        </form>
      ) : current?.secret ? (
        <form action={confirm} className="two-factor-form" data-two-factor-setup>
          <p>{labels.step1}</p>
          <p><a className="button button-navy" href={current.url}>{labels.openApp}</a></p>
          <p className="two-factor-subtitle">{labels.keyLabel}</p>
          <p><code className="two-factor-key" data-two-factor-key>{grouped(current.secret)}</code></p>
          <input type="hidden" name="url" value={current.url} />
          <label>{labels.step2}
            <input className="admin-input" name="code" required inputMode="numeric" autoComplete="one-time-code" maxLength={8} />
          </label>
          {confirmed.status === 'wrong' && <p role="alert" className="two-factor-error">{labels.wrong}</p>}
          {confirmed.status === 'error' && <p role="alert" className="two-factor-error">{labels.error}</p>}
          <button className="button button-navy" disabled={confirming}>{confirming ? labels.working : labels.confirm}</button>
        </form>
      ) : (
        <div className="two-factor-form">
          <p>{labels.offIntro}</p>
          {setup?.status === 'error' && <p role="alert" className="two-factor-error">{labels.error}</p>}
          <button type="button" className="button button-navy" disabled={starting}
            onClick={() => start(async () => setSetup(await startTwoFactor()))}>{starting ? labels.working : labels.start}</button>
        </div>
      )}
    </section>
  );
}
