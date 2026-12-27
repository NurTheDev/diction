'use client';
import {useActionState,useEffect} from 'react';
import {useTranslations} from 'next-intl';
import {useRouter} from 'next/navigation';
import {joinClassTwinAction,type ClassActionState} from '@/actions/class-admin';
import {formatNumber,type Digits} from '@/lib/admin/format';
import {SubmitButton} from './submit-button';
import {showRecycleToast} from './toast-bus';

type Side={id:string;students:number;fee:number|null;shifts:string};
export type TwinRow={name:string;year:number;main:Side;twin:Side;ask:'fee'|'routine'};

function Twin({row,digits}:{row:TwinRow;digits:Digits}){
  const t=useTranslations('classAdmin.twins'),tc=useTranslations('classAdmin'),router=useRouter();
  const [state,action,pending]=useActionState(joinClassTwinAction,{status:'idle'} as ClassActionState);
  useEffect(()=>{if(state.status==='ok'){showRecycleToast({state:{status:'ok'},success:String(state.message||''),error:''});router.refresh()}},[state,router]);
  const fee=(side:Side)=>side.fee===null?t('noFee'):formatNumber(side.fee,digits);
  return <li data-class-twin={row.twin.id}><form action={action}>
    <input type="hidden" name="main" value={row.main.id}/><input type="hidden" name="twin" value={row.twin.id}/>
    <strong>{t('name',{name:row.name,year:formatNumber(row.year,digits)})}</strong>
    <ul>{[row.main,row.twin].map(side=><li key={side.id}>{side.shifts&&`${side.shifts}: `}{t('row',{count:formatNumber(side.students,digits),fee:fee(side)})}</li>)}</ul>
    <p className="admin-help">{t(row.ask,{fee:fee(row.main)})}</p>
    {state.status!=='idle'&&state.status!=='ok'&&<p className="admin-feedback error" role="alert">{t('failed')}</p>}
    <SubmitButton pending={pending} busyLabel={tc('saving')} label={t('join')} data-class-twin-join/>
  </form></li>;
}

/** A class saved twice that the site did not join by itself, because a person has to look first. */
export function ClassTwins({rows,digits}:{rows:TwinRow[];digits:Digits}){
  const t=useTranslations('classAdmin.twins');
  return <section className="admin-panel" data-class-twins>
    <div className="admin-panel-head"><h2>{t('title')}</h2></div>
    <div className="admin-panel-body"><p className="admin-help">{t('help')}</p><ul className="class-twins">{rows.map(row=><Twin key={row.twin.id} row={row} digits={digits}/>)}</ul></div>
  </section>;
}
