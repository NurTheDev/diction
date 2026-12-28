'use client';
import { useActionState, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { backupNow, finishDriveLink, startDriveLink, type DriveState } from '@/actions/cloud-backup';

export function BackupNow() {
  const t = useTranslations('center.cloud'), router = useRouter();
  const [busy, start] = useTransition(), [status, setStatus] = useState<'idle' | 'done' | 'none' | 'error'>('idle');
  const run = () => start(async () => {
    setStatus('idle');
    // A large database takes several requests; each one goes on where the last one stopped.
    for (let turn = 0; turn < 40; turn++) {
      const answer = await backupNow().catch(() => ({ status: 'error' as const }));
      if (answer.status === 'more') continue;
      setStatus(answer.status); router.refresh(); return;
    }
  });
  return <div className="report-toolbar">
    <button type="button" className="button button-navy" onClick={run} disabled={busy} data-cloud-now>{t(busy ? 'working' : 'now')}</button>
    {status !== 'idle' && <span role="status" className={`admin-feedback${status === 'done' ? '' : ' error'}`} data-cloud-answer={status}>{t(`answer.${status}`)}</span>}
  </div>;
}

export function DriveSetup({ linked }: { linked: boolean }) {
  const t = useTranslations('center.cloud');
  const [made, make, making] = useActionState(startDriveLink, { status: 'idle' } as DriveState);
  const [state, finish, trying] = useActionState(finishDriveLink, { status: 'idle' } as DriveState);
  const [copied, setCopied] = useState(false), [url, setUrl] = useState('');
  if (state.status === 'ok') return <p role="status" className="admin-feedback" data-drive-state="ok">{t('drive.ok')}</p>;
  const steps = t.raw('drive.steps') as string[];
  return <details className="cloud-drive" data-drive-setup open={made.status === 'script' || undefined}>
    <summary>{t(linked ? 'drive.again' : 'drive.open')}</summary>
    <p>{t('drive.why')}</p>
    {!made.script ? <form action={make}>
      <button className="button button-navy" disabled={making} data-drive-start>{t(making ? 'working' : 'drive.start')}</button>
      {made.status === 'error' && <p role="alert" className="admin-feedback error">{t('drive.errors.error')}</p>}
    </form> : <>
      <label className="cloud-script">{t('drive.script')}<textarea readOnly rows={6} value={made.script} data-drive-script onFocus={(event) => event.currentTarget.select()} /></label>
      <button type="button" className="button button-navy" data-drive-copy onClick={async () => { try { await navigator.clipboard.writeText(made.script!); setCopied(true); } catch { /* the box can still be copied by hand */ } }}>{t(copied ? 'drive.copied' : 'drive.copy')}</button>
      <ol className="cloud-steps">{steps.map((step) => <li key={step}>{step}</li>)}</ol>
      <p><a className="text-link" href="https://script.google.com/home/projects/create" target="_blank" rel="noreferrer">{t('drive.go')}</a></p>
      <form action={finish} className="cloud-finish">
        <label>{t('drive.url')}<input name="url" type="url" required value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://script.google.com/macros/s/…/exec" autoComplete="off" /></label>
        <button className="button button-navy" disabled={trying} data-drive-finish>{t(trying ? 'drive.trying' : 'drive.finish')}</button>
      </form>
      {state.status !== 'idle' && <p role="alert" className="admin-feedback error" data-drive-state={state.status}>{t(`drive.errors.${state.status === 'script' ? 'error' : state.status}`)}</p>}
    </>}
  </details>;
}
