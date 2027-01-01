import {getTranslations} from 'next-intl/server';
import {cancelPaymentAction,signPaymentAction} from '@/actions/teacher-pay';
import {formatNumber,type Digits} from '@/lib/admin/format';
import {dayWord,type Language} from '@/lib/routine/time';
import type {PaymentView} from '@/lib/teacher-pay/data';
import {SignPad} from './sign-pad';

/** One payment with the teacher's signature, or the box to sign in. */
export async function PaymentCard({item,write,back,digits,language,currency,showName=false}:{item:PaymentView;write:boolean;back:string;digits:Digits;language:Language;currency:string;showName?:boolean}){
  const t=await getTranslations('teacherPay'),same=<><input type="hidden" name="back" value={back}/><input type="hidden" name="id" value={item.id}/></>,gone=item.status==='void',day=(value:string)=>dayWord(value,digits,language);
  return <li className="tp-payment" data-payment={item.id} data-void={gone||undefined} data-unsigned={!gone&&!item.signedHow||undefined}>
    <div><strong>{showName&&`${item.teacherName} · `}{currency}{formatNumber(item.amount,digits)}</strong>
      <span>{day(item.paidOn)} · {t(`method.${item.method as 'cash'}`)} · {t('classes',{n:formatNumber(item.classes,digits)})} ({day(item.from)} – {day(item.to)})</span>
      {(item.adjust!==0||item.note)&&<span>{item.adjust!==0&&`${item.adjust>0?'+':'−'}${currency}${formatNumber(Math.abs(item.adjust),digits)} `}{item.note}</span>}
      {gone&&<span>{t('cancelled')}: {item.voidReason}</span>}</div>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {!gone&&(item.signedHow?<div className="tp-signed">{item.signature&&<img src={item.signature} alt={t('sign.of',{name:item.teacherName})}/>}<small>{t(`signed.${item.signedHow as 'paper'}`)}</small></div>:<b className="admin-badge rejected">{t('unsigned')}</b>)}
    {write&&!gone&&<div className="tp-buttons">
      {!item.signedHow&&<details className="tp-edit" open={showName||undefined}><summary data-open-sign>{t('sign.open')}</summary><form action={signPaymentAction}>{same}<input type="hidden" name="how" value="screen"/><SignPad name="signature"/></form></details>}
      <form action={signPaymentAction}>{same}<input type="hidden" name="how" value={item.signedHow?'remove':'paper'}/><button type="submit" className="admin-mini-button" data-sign-how>{t(item.signedHow?'sign.remove':'sign.paper')}</button></form>
      <details className="tp-edit"><summary>{t('cancel')}</summary><p>{t('cancelHelp')}</p><form action={cancelPaymentAction} className="tp-inline">{same}<input className="admin-input" name="reason" required maxLength={500} placeholder={t('voidWhy')} aria-label={t('voidWhy')}/><button type="submit" className="admin-mini-button" data-cancel-payment>{t('cancel')}</button></form></details>
    </div>}
  </li>;
}
