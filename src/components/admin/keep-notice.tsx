'use client';
import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { Check } from 'lucide-react';
import { keepNotice } from '@/actions/editorial';
import type { ActionState } from '@/actions/admin';

/** "Still needed": the reminder about this old notice rests until it is old again. */
export function KeepNotice({ id }: { id: string }) {
  const t = useTranslations('adminPages.oldNotice');
  const [state, action, pending] = useActionState(keepNotice, { status: 'idle' } as ActionState);
  return <form action={action}>
    <input type="hidden" name="id" value={id} />
    <button className="cnt-btn cnt-btn-ghost cnt-btn-sm" disabled={pending} data-keep-notice><Check size={15} aria-hidden="true" />{t('keep')}</button>
    {state.status === 'error' && <span role="alert">{t('error')}</span>}
  </form>;
}
