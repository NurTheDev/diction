'use client';
import {useState,useTransition} from 'react';
import {useLocale,useTranslations} from 'next-intl';
import {useRouter} from '@/i18n/navigation';
import {previewClassFee,saveClassFee,type ClassFeeReply} from '@/actions/class-fee-change';
import {formatNumber,type Digits} from '@/lib/admin/format';

export function ClassFeeChange({classId,currentMonth,digits}:{classId:string;currentMonth:string;digits:Digits}){
  const t=useTranslations('center.classFee'),locale=useLocale(),router=useRouter();
  const [month,setMonth]=useState(currentMonth),[amount,setAmount]=useState(''),[reason,setReason]=useState('');
  const [preview,setPreview]=useState<ClassFeeReply|null>(null),[message,setMessage]=useState('');
  const [busy,start]=useTransition();
  const invalidate=()=>{setPreview(null);setMessage('')};
  const data=()=>{const form=new FormData();form.set('classId',classId);form.set('month',month);
    form.set('amount',amount);form.set('reason',reason);form.set('locale',locale);return form};
  const error=(status:ClassFeeReply['status'])=>t(status==='invalid'?'invalid':status==='stale'?'stale':status==='blocked'?'blocked':'error');
  return <details className="admin-panel center-class-box" data-class-fee-change>
    <summary><strong>{t('title')}</strong></summary>
    <div className="admin-panel-body">
      <p className="admin-help">{t('help')}</p>
      <form onSubmit={event=>{event.preventDefault();start(async()=>{
        setPreview(null);setMessage('');
        try{const result=await previewClassFee(data());setPreview(result);
          if(result.status!=='ok')setMessage(error(result.status));
        }catch{setMessage(t('error'))}
      })}}>
        <div className="center-form-grid">
          <label>{t('month')}<input type="month" min={currentMonth} value={month} required onChange={e=>{setMonth(e.target.value);invalidate()}} data-class-fee-month/></label>
          <label>{t('amount')}<input type="number" min="0" max="100000000" step="1" required value={amount} onChange={e=>{setAmount(e.target.value);invalidate()}} data-class-fee-amount/></label>
          <label>{t('reason')}<input type="text" minLength={3} maxLength={500} required value={reason} onChange={e=>{setReason(e.target.value);invalidate()}} data-class-fee-reason/></label>
        </div>
        <button type="submit" className="button button-navy" disabled={busy} data-class-fee-preview>{t('preview')}</button>
      </form>
      {message&&<p role="status" data-class-fee-message>{message}</p>}
      {preview?.rows&&<div data-class-fee-results>
        <p><strong>{t('count',{count:formatNumber(preview.rows.length,digits)})}</strong></p>
        <p className="admin-help">{t('scope')}</p>
        {month>currentMonth&&<p className="admin-help" data-class-fee-future-preset>{t('futurePreset')}</p>}
        <div className="admin-table-wrap"><table className="admin-table admin-responsive-table"><thead><tr>
          <th>{t('student')}</th><th>{t('before')}</th><th>{t('after')}</th><th>{t('from')}</th><th>{t('review')}</th>
        </tr></thead><tbody>{preview.rows.map(row=><tr key={row.id} data-class-fee-student={row.studentId}>
          <td data-label={t('student')}>{row.name} · {row.studentId}</td><td data-label={t('before')}>{formatNumber(row.before,digits)}</td><td data-label={t('after')}>{formatNumber(row.after,digits)}</td>
          <td data-label={t('from')}>{formatNumber(row.from.year,digits)}-{formatNumber(row.from.month,digits).padStart(2,formatNumber(0,digits))}</td>
          <td data-label={t('review')}>{row.paidMonth?t('paid',{month:row.paidMonth}):row.replaced.length?t('replaced',{count:formatNumber(row.replaced.length,digits)}):'—'}</td>
        </tr>)}</tbody></table></div>
        {preview.status==='ok'&&<button type="button" className="button button-navy" data-class-fee-save disabled={busy}
          onClick={()=>start(async()=>{
            const form=data();form.set('token',preview.token||'');
            try{const result=await saveClassFee(form);setMessage(result.status==='ok'?t('saved'):error(result.status));
              setPreview(null);if(result.status==='ok')router.refresh();
            }catch{setMessage(t('error'));setPreview(null)}
          })}>{t('save')}</button>}
      </div>}
    </div>
  </details>;
}
