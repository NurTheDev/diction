'use client';
import {useRef} from 'react';
import {useTranslations} from 'next-intl';
import {MessageCircle,Plus,Square,SquareCheck,X} from 'lucide-react';
import {phoneContactLinks} from '@/lib/center/phone';
import {MAX_LEAD_PHONES,type LeadPhoneDraft} from '@/lib/leads/lead-ui';

export const NO_PHONES:LeadPhoneDraft[]=[{number:'',whatsapp:false}];

/** A visitor's numbers, one box each, with a WhatsApp mark on the ones that have it. Every row posts `phone` and `whatsapp` together. */
export function LeadPhones({value,onChange,onTyped,inputRef,required=false,label}:{
  value:LeadPhoneDraft[];onChange:(next:LeadPhoneDraft[])=>void;onTyped?:(number:string)=>void;
  inputRef?:React.RefObject<HTMLInputElement|null>;required?:boolean;label:string;
}){
  const t=useTranslations('leads.phones');
  const box=useRef<HTMLFieldSetElement>(null);
  const set=(at:number,next:Partial<LeadPhoneDraft>)=>onChange(value.map((row,index)=>index===at?{...row,...next}:row));
  const add=()=>{onChange([...value,{number:'',whatsapp:false}]);
    requestAnimationFrame(()=>[...box.current?.querySelectorAll<HTMLInputElement>('input[name="phone"]')||[]].at(-1)?.focus())};
  return <fieldset className="lead-phones" ref={box}><legend>{label}</legend>
    {value.map((row,index)=>{const chat=row.whatsapp&&phoneContactLinks(row.number)?.whatsapp;return <div key={index} className="lead-phone-row">
      <input ref={index?undefined:inputRef} className="admin-input" name="phone" type="text" inputMode="tel" autoComplete="off" maxLength={80}
        required={required&&!index} value={row.number} aria-label={index?t('number',{n:index+1}):label}
        onChange={event=>{set(index,{number:event.target.value});onTyped?.(event.target.value)}}/>
      <input type="hidden" name="whatsapp" value={row.whatsapp?'1':''}/>
      <button type="button" className="admin-mini-button lead-phone-wa" aria-pressed={row.whatsapp} data-phone-whatsapp={index} 
        onClick={()=>set(index,{whatsapp:!row.whatsapp})}>{row.whatsapp?<SquareCheck size={18} aria-hidden="true"/>:<Square size={18} aria-hidden="true"/>}{t('hasWhatsapp')}</button>
      {chat&&<a className="admin-mini-button" href={chat} target="_blank" rel="noreferrer" data-phone-chat={index} aria-label={t('chat',{number:row.number})} title={t('chat',{number:row.number})}><MessageCircle size={18} aria-hidden="true"/></a>}
      {value.length>1&&<button type="button" className="admin-mini-button" data-phone-remove={index} aria-label={t('remove')} title={t('remove')}
        onClick={()=>onChange(value.filter((_,at)=>at!==index))}><X size={16} aria-hidden="true"/></button>}
    </div>})}
    {value.length<MAX_LEAD_PHONES&&<button type="button" className="admin-mini-button lead-phone-add" data-phone-add="" onClick={add}><Plus size={16} aria-hidden="true"/>{t('add')}</button>}
  </fieldset>;
}
