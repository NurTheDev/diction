'use client';
import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { updateIndividualPermission, type PermissionState } from '@/actions/individual-permissions';
import { baseFeatureAccess, type IndividualFeature, type ManagedPermissionRole, type PermissionOverrides } from '@/lib/admin/individual-permissions';
const idle:PermissionState={status:'idle'};
export function IndividualPermissionEditor({id,role,feature,overrides}:{id:string;role:ManagedPermissionRole;feature:IndividualFeature;overrides:PermissionOverrides}){
  const t=useTranslations('individualPermissions');
  const [state,action,pending]=useActionState(updateIndividualPermission,idle);
  const mode=overrides?.[feature]||'inherit';
  return <form className="ip-feature" action={action}>
    <input type="hidden" name="id" value={id}/><input type="hidden" name="feature" value={feature}/>
    <div className="ip-feature-name"><strong>{t(`features.${feature}`)}</strong><small>{t(`descriptions.${feature}`)}</small></div>
    <label className="ip-feature-select"><span className="sr-only">{t(`features.${feature}`)} — {t('modeLabel')}</span><select name="mode" defaultValue={mode} aria-label={`${t(`features.${feature}`)} — ${t('modeLabel')}`}>
      <option value="inherit">{t('modes.inherit',{level:t(`modes.${baseFeatureAccess(role,feature)}`)})}</option>
      <option value="none">{t('modes.none')}</option>
      <option value="read">{t('modes.read')}</option>
      <option value="write">{t('modes.write')}</option>
    </select></label>
    <button type="submit" className="admin-mini-button" disabled={pending}>{pending?t('saving'):t('save')}</button>
    {state.status!=='idle'&&<span role="status" className={state.status==='ok'?'task-ok':'task-error'}>{t(state.status==='ok'?'saved':'failed')}</span>}
  </form>;
}
