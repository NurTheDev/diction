'use client';
/**
 * The Edit mode of the visitor drawer: every field the quick-add panel can write, prefilled with
 * what the row holds, one Save and one Cancel. The rule layer validates each field again
 * (`updateLeadBasics`), so this form is a keyboard, never a gate.
 */
import {SuggestInput} from '@/components/admin/suggest-input';
import {SCHOOLS} from '@/lib/suggest/reference-lists';
import {loadSavedNames} from '@/components/admin/saved-name-loader';
import {useActionState,useEffect,useState,type ChangeEvent} from 'react';
import {useTranslations} from 'next-intl';
import {updateLeadBasicsAction} from '@/actions/leads';
import {showRecycleToast} from '@/components/admin/recycle-toast-host';
import {
  LEAD_GROUP_OPTIONS,LEAD_MEDIUM_OPTIONS,LEAD_SHIFT_OPTIONS,LEAD_SOURCE_OPTIONS,LEAD_STATUS_OPTIONS,
  groupLabel,idleLeadForm,mediumLabel,shiftLabel,sourceLabel,statusLabel,type LeadRowView,
} from '@/lib/leads/lead-ui';
import {ClassSelect} from '@/components/admin/class-select';
import {LeadPhones,NO_PHONES} from './lead-phones';
import {TrialStatusHelp} from './trial-status-help';
import {type Digits} from '@/lib/admin/format';

/** The fields this form lets the operator type or pick — the ones the draft must keep. */
const DRAFT_FIELDS=['studentName','guardianName','classLabel','school','interestedIn','status','group',
  'shift','medium','source'] as const;
type DraftField=typeof DRAFT_FIELDS[number];
type LeadDraft=Record<DraftField,string>;

export function LeadEditForm({row,language,digits,onDone}:{
  row:LeadRowView;language:'bn'|'en';digits:Digits;onDone:()=>void;
}){
  const t=useTranslations('leads');
  const [state,action,pending]=useActionState(updateLeadBasicsAction,idleLeadForm);
  /* The form is a keyboard, so what is on it has to survive everything that happens around it: a refusal
     re-reads the row this form was seeded from, and a field that keeps its value only in the DOM hands
     back the seed instead of the sentence the operator typed. The draft is taken once, when the drawer
     opens this mode, and the fields read from it — the same contract the Students inline edit keeps. */
  const [draft,setDraft]=useState<LeadDraft>(()=>({
    studentName:row.studentName,guardianName:row.guardianName,classLabel:row.classLabel||String(row.classGroup??''),
    school:row.school,interestedIn:row.interestedIn,status:row.status,group:row.group,shift:row.shift,
    medium:row.medium,source:row.source,
  }));
  const [phones,setPhones]=useState(()=>row.phones.length?row.phones.map(phone=>({number:phone.number,whatsapp:phone.marked})):NO_PHONES);
  const keepTyped=(event:ChangeEvent<HTMLInputElement|HTMLSelectElement>):void=>{
    const target=event.target as HTMLInputElement|HTMLSelectElement;
    const name=target?.name as DraftField|undefined;
    if(!name||!DRAFT_FIELDS.includes(name))return;
    const value=target.value;
    setDraft(current=>({...current,[name]:value}));
  };
  useEffect(()=>{
    if(state.status==='ok'&&state.message){showRecycleToast({state:{status:'ok'},success:state.message,error:''});onDone()}
  },[state,onDone]);
  return <form action={action} className="lead-edit-form" data-lead-edit="">
    <input type="hidden" name="id" value={row.id}/>
    <label>{t('colVisitor')}<input className="admin-input" name="studentName" value={draft.studentName} onChange={keepTyped} required maxLength={120}/></label>
    <label>{t('guardian')}<input className="admin-input" name="guardianName" value={draft.guardianName} onChange={keepTyped} maxLength={120}/></label>
    <LeadPhones label={t('row.phone')} value={phones} onChange={setPhones}/>
    <label>{t('colClass')}<ClassSelect value={draft.classLabel} onChange={classLabel=>setDraft(current=>({...current,classLabel}))} digits={digits} language={language}/></label>
    <label>{t('school')}<SuggestInput items={SCHOOLS} loadSaved={()=>loadSavedNames('school')} className="admin-input" name="school" value={draft.school} onChange={keepTyped} maxLength={160}/></label>
    <label>{t('interested')}<input className="admin-input" name="interestedIn" value={draft.interestedIn} onChange={keepTyped} maxLength={200}/></label>
    <div className="lead-edit-grid">
      <label>{t('colStatus')}<select className="admin-select" name="status" value={draft.status} onChange={keepTyped}>
        {LEAD_STATUS_OPTIONS.map(option=><option key={option} value={option}>{statusLabel(t,option)}</option>)}</select>
        <TrialStatusHelp lead={row.id} running={row.trial?.open} status={draft.status}/></label>
      <label>{t('group')}<select className="admin-select" name="group" value={draft.group} onChange={keepTyped}>
        {LEAD_GROUP_OPTIONS.map(option=><option key={option} value={option}>{groupLabel(t,option)}</option>)}</select></label>
      <label>{t('shift')}<select className="admin-select" name="shift" value={draft.shift} onChange={keepTyped}>
        {LEAD_SHIFT_OPTIONS.map(option=><option key={option} value={option}>{shiftLabel(t,option)}</option>)}</select></label>
      <label>{t('medium')}<select className="admin-select" name="medium" value={draft.medium} onChange={keepTyped}>
        {LEAD_MEDIUM_OPTIONS.map(option=><option key={option} value={option}>{mediumLabel(t,option)}</option>)}</select></label>
      <label>{t('source')}<select className="admin-select" name="source" value={draft.source} onChange={keepTyped}>
        {LEAD_SOURCE_OPTIONS.map(option=><option key={option} value={option}>{sourceLabel(t,option)}</option>)}</select></label>
    </div>
    {state.status==='error'&&<p className="admin-feedback error" role="alert">{state.message}</p>}
    <div className="lead-edit-foot">
      <button type="submit" className="button button-navy" disabled={pending} data-lead-edit-save>{t('row.save')}</button>
      <button type="button" className="admin-mini-button" onClick={onDone} data-lead-edit-cancel>{t('row.cancel')}</button>
    </div>
  </form>;
}
