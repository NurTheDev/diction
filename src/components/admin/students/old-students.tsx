'use client';
import { useActionState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { bringBackOldStudent, eraseOldStudent, type OldStudentState } from '@/actions/old-students';
import { ConfirmSubmit } from '@/components/admin/confirm-submit';

export function OldStudentTools({ id, name, canErase }: { id: string; name: string; canErase: boolean }) {
  const t = useTranslations('center.cloud.old');
  const [back, bring, bringing] = useActionState(bringBackOldStudent, { status: 'idle' } as OldStudentState);
  const [erased, erase, erasing] = useActionState(eraseOldStudent, { status: 'idle' } as OldStudentState);
  const locale = <input type="hidden" name="locale" value={useLocale()} />;
  const state = back.status !== 'idle' ? back.status : erased.status;
  return <div className="report-toolbar">
    <form action={bring}><input type="hidden" name="id" value={id} />{locale}<button className="button button-navy" disabled={bringing} data-old-back>{t(bringing ? 'reading' : 'bring')}</button></form>
    {canErase && <form action={erase}><input type="hidden" name="id" value={id} />{locale}<ConfirmSubmit label={t('erase')} itemName={name} body={t('eraseBody')} disabled={erasing} /></form>}
    {state !== 'idle' && <p role="alert" className="admin-feedback error" data-old-answer={state}>{t(`errors.${state}`)}</p>}
  </div>;
}
