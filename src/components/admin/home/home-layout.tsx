'use client';
import {useState,useTransition} from 'react';
import {useTranslations} from 'next-intl';
import {ArrowDown,ArrowUp,LayoutDashboard} from 'lucide-react';
import {saveHomeLayout} from '@/actions/home-layout';
import type {HomeCard} from '@/lib/admin/home-layout';
import {useRouter} from '@/i18n/navigation';
import {FormBox} from '@/components/admin/form-box';

/** Which cards an admin keeps on the home page, and in what order. `all` holds only cards this person may see. */
export function HomeLayout({shown,all}:{shown:HomeCard[];all:HomeCard[]}){
  const t=useTranslations('homeLayout'),router=useRouter();
  const start=()=>[...shown,...all.filter(card=>!shown.includes(card))];
  const [open,setOpen]=useState(false),[order,setOrder]=useState(start),[on,setOn]=useState<ReadonlySet<HomeCard>>(new Set(shown));
  const [busy,run]=useTransition(),[failed,setFailed]=useState(false);
  const move=(at:number,to:number)=>setOrder(old=>{const next=[...old];[next[at],next[to]]=[next[to],next[at]];return next});
  const save=(cards:HomeCard[]|null)=>run(async()=>{
    const {ok}=await saveHomeLayout(cards).catch(()=>({ok:false}));
    setFailed(!ok);if(ok){setOpen(false);router.refresh()}
  });
  return <>
    <button type="button" className="admin-mini-button" data-home-layout onClick={()=>{setOrder(start());setOn(new Set(shown));setFailed(false);setOpen(true)}}><LayoutDashboard size={16} aria-hidden="true"/>{t('open')}</button>
    {open&&<FormBox title={t('title')} help={t('help')} size="sm" onClose={()=>setOpen(false)}>
      <ul className="hl-list">{order.map((card,at)=><li key={card} data-home-card={card}>
        <label><input type="checkbox" checked={on.has(card)} onChange={()=>setOn(old=>{const next=new Set(old);if(!next.delete(card))next.add(card);return next})}/>{t(`cards.${card}`)}</label>
        <button type="button" className="admin-mini-button" disabled={!at} aria-label={t('up',{name:t(`cards.${card}`)})} onClick={()=>move(at,at-1)}><ArrowUp size={16} aria-hidden="true"/></button>
        <button type="button" className="admin-mini-button" disabled={at===order.length-1} aria-label={t('down',{name:t(`cards.${card}`)})} onClick={()=>move(at,at+1)}><ArrowDown size={16} aria-hidden="true"/></button></li>)}</ul>
      {failed&&<p role="alert" className="admin-feedback error">{t('failed')}</p>}
      <div className="hl-actions"><button type="button" className="button button-navy" disabled={busy} data-home-save onClick={()=>save(order.filter(card=>on.has(card)))}>{t(busy?'saving':'save')}</button>
        <button type="button" className="admin-mini-button" disabled={busy} data-home-reset onClick={()=>save(null)}>{t('reset')}</button></div>
    </FormBox>}
  </>;
}
