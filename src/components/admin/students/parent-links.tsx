'use client';
import {useState,useTransition} from 'react';
import {useTranslations} from 'next-intl';
import {useRouter} from '@/i18n/navigation';
import {confirmParentLinks,removeParentLink,setConfirmedParentsOnly} from '@/actions/parent-links';

/** Confirmed children only, or a matching number as well. */
export function ParentLinkSwitch({on,waiting,none}:{on:boolean;waiting:string;none:boolean}){
  const t=useTranslations('accounts.links'),router=useRouter(),[busy,start]=useTransition(),[failed,setFailed]=useState(false);
  return <section className="admin-panel rs-panel pl-switch" data-links-only={on?'on':'off'}>
    <h2>{t(on?'onTitle':'offTitle')}</h2><p>{t(on?'onHelp':'offHelp')}</p>
    {!none&&<p className="admin-help">{t(on?'onWaiting':'offWaiting',{count:waiting})}</p>}
    <button type="button" className={`button ${on?'button-outline':'button-navy'}`} disabled={busy} data-links-switch onClick={()=>start(async()=>{
      const answer=await setConfirmedParentsOnly(!on).catch(()=>({status:'error' as const}));setFailed(answer.status!=='ok');router.refresh()})}>{t(busy?'working':on?'turnOff':'turnOn')}</button>
    {failed&&<p role="alert" className="admin-feedback error">{t('failed')}</p>}
  </section>;
}

interface Row{id:string;name:string;phone:string;children:{id:string;name:string;className:string;code:string;guardian:string;confirmed:boolean;phone:boolean}[]}
export function ParentLinkList({rows}:{rows:Row[]}){
  const t=useTranslations('accounts.links'),router=useRouter(),[busy,start]=useTransition();
  const [picked,setPicked]=useState<ReadonlySet<string>>(new Set()),[answer,setAnswer]=useState<'ok'|'error'|null>(null);
  const open=rows.flatMap(row=>row.children.filter(child=>!child.confirmed).map(child=>`${row.id}:${child.id}`));
  const toggle=(key:string)=>setPicked(old=>{const next=new Set(old);if(!next.delete(key))next.add(key);return next});
  const run=(work:()=>Promise<{status:'ok'|'error'}>)=>start(async()=>{const {status}=await work().catch(()=>({status:'error' as const}));setAnswer(status);setPicked(new Set());router.refresh()});
  return <>
    {!!open.length&&<div className="report-toolbar">
      <button type="button" className="admin-mini-button" disabled={busy} onClick={()=>setPicked(picked.size===open.length?new Set():new Set(open))} data-links-all>{t(picked.size===open.length?'clear':'all')}</button>
      <button type="button" className="button button-navy" disabled={busy||!picked.size} data-links-confirm
        onClick={()=>run(()=>confirmParentLinks([...picked].map(key=>{const [parent,student]=key.split(':');return {parent,student}})))}>{t(busy?'working':'confirm',{count:picked.size})}</button></div>}
    {answer&&<p role="status" className={`admin-feedback${answer==='ok'?'':' error'}`} data-links-answer={answer}>{t(answer==='ok'?'saved':'failed')}</p>}
    <div className="admin-table-wrap"><table className="admin-table admin-responsive-table"><thead><tr><th>{t('parent')}</th><th>{t('children')}</th></tr></thead><tbody>
      {rows.map(row=><tr key={row.id} data-link-parent={row.id}><td data-label={t('parent')}><strong>{row.name}</strong><br/>{row.phone}</td><td data-label={t('children')}><ul className="pl-children">{row.children.map(child=>{const key=`${row.id}:${child.id}`;
        const text=<span><strong>{child.name}</strong> {[child.className,child.code].filter(Boolean).join(' · ')}{child.guardian&&<small>{t('guardian',{name:child.guardian})}</small>}{!child.phone&&<small>{t('otherNumber')}</small>}</span>;
        return <li key={child.id}>{child.confirmed?<>{text}<span className="pl-done">{t('confirmed')}</span><button type="button" className="admin-mini-button" disabled={busy} data-link-remove={key} onClick={()=>run(()=>removeParentLink({parent:row.id,student:child.id}))}>{t('remove')}</button></>
          :<label><input type="checkbox" checked={picked.has(key)} disabled={busy} onChange={()=>toggle(key)} data-link-pick={key}/>{text}</label>}</li>})}</ul></td></tr>)}
    </tbody></table></div></>;
}
