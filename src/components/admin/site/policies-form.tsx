'use client';
import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { savePolicy } from '@/actions/policies';
import { POLICY_KEYS, POLICY_MAX, type PolicyKey, type PolicyText } from '@/lib/content/policy-text';
import { Link, useRouter } from '@/i18n/navigation';

export type PolicyDraft = PolicyText & { /** Nothing saved yet: this is the text we prepared. */ fresh: boolean };
function One({ name, value }: { name: PolicyKey; value: PolicyDraft }) {
  const t = useTranslations('policyForm'), router = useRouter(), [bn, setBn] = useState(value.bn), [en, setEn] = useState(value.en), [answer, setAnswer] = useState<'draft' | 'live' | 'failed' | ''>(''), [busy, start] = useTransition(), [open] = useState(!value.published); // stays open after Publish, so the answer is seen
  const save = (published: boolean) => start(async () => { const ok = await savePolicy(name, { bn, en, published }).catch(() => false); setAnswer(ok ? published ? 'live' : 'draft' : 'failed'); if (ok) router.refresh(); });
  return <details className="hc-more" open={open} data-policy={name}><summary>{t(name)} <span className="admin-badge" data-live={value.published}>{t(value.published ? 'isLive' : value.fresh ? 'isFresh' : 'isDraft')}</span></summary>
    <div className="hc-fields">
      <label>{t('bangla')}<textarea className="admin-textarea" rows={14} maxLength={POLICY_MAX} value={bn} onChange={(event) => setBn(event.target.value)} /></label>
      <label>{t('english')}<textarea className="admin-textarea" rows={10} maxLength={POLICY_MAX} value={en} onChange={(event) => setEn(event.target.value)} /></label>
      <p className="admin-help">{t('format')}</p>
      <div className="hc-save"><button type="button" className="button button-navy" disabled={busy || bn.trim().length < 20} onClick={() => save(true)} data-policy-publish>{t('publish')}</button>
        <button type="button" className="admin-mini-button" disabled={busy || bn.trim().length < 20} onClick={() => save(false)}>{t(value.published ? 'unpublish' : 'saveDraft')}</button>
        {value.published && <Link href={`/${name}`} className="text-link" target="_blank">{t('see')}</Link>}
        {answer && <p role="status" className={`admin-feedback ${answer === 'failed' ? 'error' : 'success'}`}>{t(`answer.${answer}`)}</p>}</div>
    </div></details>;
}
export function PoliciesForm({ values }: { values: Record<PolicyKey, PolicyDraft> }) {
  const t = useTranslations('policyForm');
  return <div className="hc"><h2>{t('title')}</h2><p className="notice-box">{t('help')}</p>{POLICY_KEYS.map((key) => <One key={key} name={key} value={values[key]} />)}</div>;
}
