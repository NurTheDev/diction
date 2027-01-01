'use client';
import {useActionState,useEffect} from 'react';
import {useTranslations} from 'next-intl';
import {useRouter} from 'next/navigation';
import {saveClassFeesAction,type ClassActionState} from '@/actions/class-admin';
import {formatNumber,type Digits} from '@/lib/admin/format';
import {SubmitButton} from '@/components/admin/submit-button';
import {showRecycleToast} from '@/components/admin/toast-bus';

/** Classes with students and no fee, last year's fee already typed: check the numbers, press once. */
export function ClassYearFees({rows,year,digits}:{rows:{id:string;name:string;students:number;last:number}[];year:number;digits:Digits}){
  const t=useTranslations('classAdmin.yearFees'),tc=useTranslations('classAdmin'),router=useRouter();
  const [state,action,pending]=useActionState(saveClassFeesAction,{status:'idle'} as ClassActionState);
  useEffect(()=>{if(state.status==='ok'){showRecycleToast({state:{status:'ok'},success:String(state.message||''),error:''});router.refresh()}},[state,router]);
  return <section className="admin-panel" id="class-fees" data-class-year-fees>
    <div className="admin-panel-head"><h2>{t('title',{year:formatNumber(year,digits)})}</h2></div>
    <div className="admin-panel-body">
      <p className="admin-help">{t('help')}</p>
      <form action={action} onReset={event=>event.preventDefault()}>
        <ul className="cm-setup-rows">{rows.map(row=><li key={row.id} data-class-fee-row={row.id}>
          <label htmlFor={`fee-${row.id}`}>{row.name} <small className="admin-help">{t('students',{count:formatNumber(row.students,digits)})}</small></label>
          <input id={`fee-${row.id}`} className="admin-input" name={`fee:${row.id}`} inputMode="numeric" maxLength={9}
            defaultValue={row.last||''} placeholder={tc('feeNone')}/>
        </li>)}</ul>
        {state.status!=='idle'&&state.status!=='ok'&&<p className="admin-feedback error" role="alert">{state.status==='invalid'?t('invalid'):tc('saveFailed')}</p>}
        <div className="routine-form-actions cm-actions"><SubmitButton pending={pending} busyLabel={tc('saving')} label={t('save')} data-class-fees-save/></div>
      </form>
    </div>
  </section>;
}
