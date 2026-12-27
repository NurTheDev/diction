'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Check, Copy, Eye, EyeOff, KeyRound, ShieldAlert, UserPlus } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { provisionStudentAccount, type CenterActionState } from '@/actions/center-students';
import type { IssuedStudentCredentials } from '@/lib/center/student-account';

const idle: CenterActionState = { status: 'idle' };

/** Clipboard with a textarea fallback for non-secure origins / older WebViews. */
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to selection copy */
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

function CopyButton({ text, label }: { text: string | (() => string); label: string }) {
  const t = useTranslations('center');
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return (
    <button
      type="button"
      className="admin-mini-button cred-copy"
      aria-label={`${label}`}
      onClick={async () => {
        const value = typeof text === 'function' ? text() : text;
        const ok = await copyText(value);
        if (ok) setCopied(true);
      }}>
      {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
      <span>{copied ? t('account.copied') : label}</span>
    </button>
  );
}

/**
 * Shown ONCE, in the server action's reply that created or reset the account.
 * Nothing here is ever re-fetched: reloading or navigating away discards the plaintext password.
 */
export function StudentCredentialsCard({
  credentials,
  name,
  profileHref,
}: {
  credentials: IssuedStudentCredentials;
  /** Whose login it is, for the copied message. */
  name?: string;
  profileHref?: string;
}) {
  const t = useTranslations('center');
  const locale = useLocale();
  const [revealed, setRevealed] = useState(true);
  let kindLabel = t('account.kindStudentId');
  if (credentials.kind === 'email') kindLabel = t('account.kindEmail');
  else if (credentials.kind === 'phone') kindLabel = t('account.kindPhone');

  /* Built on click only: `window` is never touched during SSR, so server and client HTML match. */
  const buildHandoff = () =>
    [
      name ? `${t('account.handoffName')}: ${name}` : '',
      `${t('account.handoffId')}: ${credentials.value}`,
      `${t('account.handoffPassword')}: ${credentials.temporaryPassword}`,
      `${t('account.handoffUrl')}: ${window.location.origin}/${locale}/login`,
      t('account.handoffRule'),
    ]
      .filter(Boolean)
      .join('\n');

  return (
    <section className="cred-card" aria-label={t('account.issuedTitle')} data-student-credentials>
      <div className="cred-head">
        <span className="cred-icon" aria-hidden="true">
          <KeyRound size={20} />
        </span>
        <div>
          <h3>{t('account.issuedTitle')}</h3>
          <p>{t('account.issuedOnce')}</p>
        </div>
      </div>

      <dl className="cred-grid">
        <div className="cred-row">
          <dt>{t('account.signInWith', { kind: kindLabel })}</dt>
          <dd>
            <code className="cred-value" data-credential-identifier>
              {credentials.value}
            </code>
            <CopyButton text={credentials.value} label={t('account.copy')} />
          </dd>
        </div>
        <div className="cred-row">
          <dt>{t('account.temporaryPassword')}</dt>
          <dd>
            <code
              className={`cred-value cred-secret ${revealed ? '' : 'is-masked'}`}
              data-credential-password>
              {revealed ? credentials.temporaryPassword : '••••-••••-••••'}
            </code>
            <button
              type="button"
              className="admin-mini-button cred-copy"
              aria-pressed={revealed}
              aria-label={revealed ? t('account.hide') : t('account.show')}
              onClick={() => setRevealed((v) => !v)}>
              {revealed ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
            </button>
            <CopyButton text={credentials.temporaryPassword} label={t('account.copy')} />
          </dd>
        </div>
        {credentials.studentCode && <div className="cred-row">
          <dt>{t('id')}</dt>
          <dd>
            <code className="cred-value">{credentials.studentCode}</code>
          </dd>
        </div>}
      </dl>

      {credentials.phoneShared && (
        <p className="cred-note" role="note">
          {t('account.phoneShared')}
        </p>
      )}

      <p className="cred-rule">
        <ShieldAlert size={16} aria-hidden="true" />
        <span>{t('account.mustChange')}</span>
      </p>

      <div className="cred-actions">
        <CopyButton text={buildHandoff} label={t('account.copyAll')} />
        <Link className="admin-mini-button" href={`/${locale}/login`} target="_blank" rel="noopener noreferrer">
          {t('account.openLogin')}
        </Link>
        {profileHref && (
          <Link className="button button-navy" href={profileHref} data-credentials-view-profile>
            {t('view')} →
          </Link>
        )}
      </div>
    </section>
  );
}

/**
 * Student profile door: creates a portal login for a student enrolled before auto-provisioning, or
 * issues a fresh temporary password after explicit confirmation (revoking all existing sessions).
 */
export function StudentAccountDoor({
  id,
  email,
  hasAccount,
}: {
  id: string;
  email: string;
  hasAccount: boolean;
}) {
  const t = useTranslations('center');
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, action, pending] = useActionState(provisionStudentAccount, idle);
  const [confirmed, setConfirmed] = useState(false);
  const [emailValue, setEmailValue] = useState(email);
  const [resetMode, setResetMode] = useState(hasAccount);

  useEffect(() => {
    if (state.status === 'ok' && state.credentials) {
      dialog.current?.close();
      setConfirmed(false);
    }
  }, [state]);

  const open = (reset: boolean) => {
    setResetMode(reset);
    setConfirmed(false);
    dialog.current?.showModal();
  };

  return (
    <section className="admin-panel profile-panel" data-student-account-panel>
      <div className="admin-panel-head">
        <span className="student-detail-card-icon" aria-hidden="true"><KeyRound size={19} /></span>
        <h2>{t('account.panelTitle')}</h2>
        <span className={`admin-badge ${hasAccount ? 'enabled' : 'pending'}`}>
          {hasAccount ? t('account.statusActive') : t('account.statusMissing')}
        </span>
      </div>
      <div className="admin-panel-body">
        <p className="admin-help">
          {hasAccount ? t('account.panelHasAccount') : t('account.panelNoAccount')}
        </p>
        <div className="overview-drawer-actions">
          <button
            type="button"
            className="admin-mini-button"
            onClick={() => open(hasAccount)}
            data-student-account-open>
            <KeyRound size={16} aria-hidden="true" />
            {hasAccount ? t('account.resetButton') : t('account.createButton')}
          </button>
        </div>

        {state.status === 'ok' && state.credentials && (
          <StudentCredentialsCard credentials={state.credentials} />
        )}
      </div>

      <dialog
        ref={dialog}
        className="admin-dialog"
        aria-label={resetMode ? t('account.resetTitle') : t('account.createTitle')}
        onClose={() => setConfirmed(false)}>
        <form action={action}>
          <div className="admin-dialog-head">
            <h2>{resetMode ? t('account.resetTitle') : t('account.createTitle')}</h2>
            <button
              type="button"
              className="admin-mini-button"
              onClick={() => dialog.current?.close()}
              aria-label={t('back')}>
              ×
            </button>
          </div>
          <input type="hidden" name="id" value={id} />
          {/* Never name a field `reset`: it hides form.reset(), which React calls after the action. */}
          {resetMode && <input type="hidden" name="renewPassword" value="1" />}
          <p className="admin-help">
            {resetMode ? t('account.resetConfirmHelp') : t('account.createHelp')}
          </p>
          {!resetMode && (
            <label>
              {t('account.emailLabel')}
              <input
                className="admin-input"
                type="email"
                name="email"
                maxLength={254}
                autoComplete="off"
                value={emailValue}
                onChange={(e) => setEmailValue(e.target.value)}
                placeholder="student@example.com"
              />
              <small className="admin-help">{t('account.emailHelp')}</small>
            </label>
          )}
          {resetMode && (
            <label className="admin-check">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              <span>{t('account.resetAcknowledge')}</span>
            </label>
          )}
          {state.status !== 'idle' && state.status !== 'ok' && (
            <p className="admin-feedback error" role="alert">
              {state.fields?.includes('email') && state.status === 'conflict'
                ? t('account.emailTaken')
                : state.status === 'conflict'
                  ? t('account.alreadyExists')
                  : state.status === 'invalid'
                    ? t('account.invalidEmail')
                    : t('failure')}
            </p>
          )}
          <div className="overview-drawer-actions">
            <button
              type="submit"
              className="button button-navy"
              disabled={pending || (resetMode && !confirmed)}
              data-student-account-submit>
              {pending
                ? t('saving')
                : resetMode
                  ? t('account.resetSubmit')
                  : t('account.createSubmit')}
            </button>
            <button
              type="button"
              className="admin-mini-button"
              onClick={() => dialog.current?.close()}>
              {t('back')}
            </button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
