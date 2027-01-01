'use client';
import {useState,useTransition} from 'react';
import {useRouter} from 'next/navigation';
import {useTranslations} from 'next-intl';
import {monthNames,type MonthTable} from '@/lib/admin/months';
import {reviseCenterPayment} from '@/actions/center-payment-history';
import type {loadCashStudent} from '@/actions/center-daily';
import {formatNumber,formatDate} from '@/lib/admin/format';
import {typeLabelKey} from '@/lib/reports/vocab';

type Student=Awaited<ReturnType<typeof loadCashStudent>>;
type Mode='void'|'edit';

type Dialog={
  open:boolean;
  mode:Mode|null;
  id:string;
  amount:number;
  note:string;
  reason:string;
};

const emptyDialog:Dialog={
  open:false,
  mode:null,
  id:'',
  amount:0,
  note:'',
  reason:'',
};

export function PaymentHistory({
  student,
  canWrite=true,
  digits='en',
  language='en',
}:{
  student:Student;
  canWrite?:boolean;
  digits?:'bn'|'en';
  language?:'bn'|'en';
}) {
  const months=monthNames(
    useTranslations('common').raw('monthsShort') as MonthTable,
  );
  const h=useTranslations('payHistory');
  const r=useTranslations('reports');
  const [error,setError]=useState('');
  const [pending,start]=useTransition();
  const router=useRouter();
  const [dialog,setDialog]=useState<Dialog>(emptyDialog);

  const paidMonths=student.months.filter((m)=>m.status==='PAID').length;
  const dueMonths=student.months.filter((m)=>m.status==='DUE').length;
  const pendingMonths=student.months.filter((m)=>m.status==='PENDING').length;
  const totalCollected=student.ledger
    .filter((p)=>p.status==='valid')
    .reduce((s,p)=>s+p.amount,0);

  function openDialog(mode:Mode,id:string,amount:number,note:string){
    setDialog({open:true,mode,id,amount,note,reason:''});
    setError('');
  }
  function closeDialog(){
    setDialog(emptyDialog);
    setError('');
  }

  return (
    <section className="admin-panel pay-history">
      <div className="admin-panel-head">
        <h2>{h('title')} · {formatNumber(student.year,digits)}</h2>
      </div>
      <div className="admin-panel-body pay-body">
        {error&&<p role="alert">{error}</p>}
        <div className="pay-strip">
          <span className="pay-stat pay-stat-collected">
            {h('stat.collected')}: {h('taka')}{formatNumber(totalCollected,digits)}
          </span>
          <span className="pay-stat pay-stat-paid">
            {formatNumber(paidMonths,digits)} {h('stat.paidMonths')}
          </span>
          <span className="pay-stat pay-stat-due">
            {formatNumber(dueMonths,digits)} {h('stat.dueMonths')}
          </span>
          <span className="pay-stat pay-stat-pending">
            {formatNumber(pendingMonths,digits)} {h('stat.pendingMonths')}
          </span>
        </div>
        <div className="pay-section">
          <h3 className="pay-section-title">{h('section.months')}</h3>
          <div className="daily-months">
            {student.months.map((m)=>(
              <div className={`daily-month daily-${m.status.toLowerCase()}`} key={m.month}>
                <strong>
                  {months[m.month-1]} {formatNumber(student.year,digits)}
                </strong>
                <small>{h(`status.${m.status}`)}</small>
                {m.receipts.map((r,i)=>(
                  <small key={i}>
                    {r.receipt||'—'} · {h('taka')}{formatNumber(r.amount,digits)}
                  </small>
                ))}
              </div>
            ))}
          </div>
        </div>
        <div className="pay-section">
          <h3 className="pay-section-title">{h('section.ledger')}</h3>
          {student.ledger.length===0 ? (
            <div className="pay-empty">{h('ledger.empty')}</div>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table admin-responsive-table" data-payment-list>
                <thead>
                  <tr>
                    <th>{h('thFee')}</th>
                    <th>{h('thMonth')}</th>
                    <th>{h('thReceipt')}</th>
                    <th>{h('thAmount')}</th>
                    <th>{h('thDate')}</th>
                    <th>{h('thStatus')}</th>
                    <th>{h('thAction')}</th>
                  </tr>
                </thead>
                <tbody>
                  {student.ledger.map((p)=>(
                    <tr key={p.id}>
                      <td data-label={h('thFee')}>{r(typeLabelKey(p.type))}</td>
                      <td data-label={h('thMonth')}>
                        {p.month?`${months[p.month-1]} `:''}{formatNumber(p.year,digits)}
                      </td>
                      <td data-label={h('thReceipt')}>{p.receipt||'—'}</td>
                      <td data-label={h('thAmount')}>{h('taka')}{formatNumber(p.amount,digits)}</td>
                      <td data-label={h('thDate')}>{formatDate(p.date,digits,language)}</td>
                      <td data-label={h('thStatus')}>
                        {p.status==='void'
                          ?`${h('void')} · ${p.reason}`
                          :h('status.valid')}
                      </td>
                      <td data-label={h('thAction')}>
                        {canWrite&&p.status==='valid'&&(
                          <>
                            <button
                              className="pay-btn pay-btn-edit"
                              disabled={pending||dialog.open}
                              type="button"
                              onClick={()=>openDialog('edit',p.id,p.amount,p.note)}
                            >
                              {h('edit')}
                            </button>
                            {' '}
                            <button
                              className="pay-btn pay-btn-void"
                              disabled={pending||dialog.open}
                              type="button"
                              onClick={()=>openDialog('void',p.id,p.amount,p.note)}
                            >
                              {h('void')}
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {dialog.open&&(
          <div className="admin-dialog" role="dialog" aria-modal="true">
            <h3>
              {dialog.mode==='void'?h('dialog.voidLabel'):h('dialog.editLabel')}
            </h3>
            <form
              onSubmit={(event)=>{
                event.preventDefault();
                const form=new FormData(event.currentTarget);
                form.set('id',dialog.id);
                form.set('mode',dialog.mode!);
                start(async()=>{
                  const r=await reviseCenterPayment(form);
                  if(!r.ok){setError(h(r.errorKey||'notRevised'));return;}
                  setError('');
                  closeDialog();
                  router.refresh();
                });
              }}
            >
              <label>
                {h('dialog.reason')}
                <input
                  name="reason"
                  defaultValue={dialog.reason}
                  required
                  minLength={3}
                  maxLength={500}
                />
              </label>
              {dialog.mode==='edit'&&(
                <>
                  <label>
                    {h('dialog.amount')}
                    <input
                      name="amount"
                      type="number"
                      min="1"
                      max="100000000"
                      defaultValue={String(dialog.amount)}
                      required
                    />
                  </label>
                  <label>
                    {h('dialog.note')}
                    <input name="note" defaultValue={dialog.note} maxLength={1000} />
                  </label>
                </>
              )}
              <div className="admin-dialog-actions">
                <button type="button" onClick={closeDialog}>
                  {h('dialog.cancel')}
                </button>
                <button type="submit" disabled={pending}>
                  {h('dialog.save')}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </section>
  );
}
