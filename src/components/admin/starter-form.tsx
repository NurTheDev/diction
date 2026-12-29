'use client';
import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { answerStarter } from '@/actions/starter';
import type { ActionState } from '@/actions/admin';

export function StarterForm() {
  const t = useTranslations('adminPages.starter');
  const [state, action, pending] = useActionState(answerStarter, { status: 'idle' } as ActionState);
  return <form action={action} className="starter-actions">
    <button className="button button-navy" name="answer" value="add" disabled={pending}>{t(pending ? 'adding' : 'add')}</button>
    <button className="admin-mini-button" name="answer" value="skip" disabled={pending} onClick={(event) => { if (!window.confirm(t('skipConfirm'))) event.preventDefault(); }}>{t('skip')}</button>
    {state.status === 'error' && <p role="alert" className="admin-feedback error">{t('error')}</p>}
  </form>;
}
