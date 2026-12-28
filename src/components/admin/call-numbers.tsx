import {MessageCircle,Phone} from 'lucide-react';
import {formatDigits,type Digits} from '@/lib/admin/format';
import type {LeadPhoneView} from '@/lib/leads/lead-ui';

/** Every number of a visitor, written out: a desk computer cannot dial, so the number itself must be readable. */
export function CallNumbers({phones,digits,label}:{phones:LeadPhoneView[];digits:Digits;label:string}){
  return <span className="vc-numbers">{phones.map(phone=><span key={phone.number} className="vc-number">
    <a href={phone.tel} data-visitor-number={phone.number}><Phone size={14} aria-hidden="true"/>{formatDigits(phone.number,digits)}</a>
    {phone.whatsapp&&<a href={phone.whatsapp} target="_blank" rel="noreferrer" data-visitor-whatsapp><MessageCircle size={14} aria-hidden="true"/>{label}</a>}
  </span>)}</span>;
}
