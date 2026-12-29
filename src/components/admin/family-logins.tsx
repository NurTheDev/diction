'use client';

import {useEffect,useState,useTransition} from 'react';
import {useLocale,useTranslations} from 'next-intl';
import {MessageCircle,Printer} from 'lucide-react';
import {makeFamilyLogins,type FamilyLogin} from '@/actions/center-students';
import {useRouter} from '@/i18n/navigation';
import {formatNumber,type Digits} from '@/lib/admin/format';
import {phoneContactLinks} from '@/lib/center/phone';

type Who='guardian'|'student';
type Row={id:string;name:string;phone:string;guardian:boolean;student:boolean};
export type Slip={id:string;who:Who;name:string;phone:string;value:string;password:string};

export function LoginSlip({slip,loginUrl}:{slip:Slip;loginUrl:string}){
  const t=useTranslations('accounts.families'),[opened,setOpened]=useState(false),chat=phoneContactLinks(slip.phone),title=t(`slip.${slip.who}`,{name:slip.name});
  const message=[title,`${t('id')}: ${slip.value}`,`${t('password')}: ${slip.password}`,loginUrl,t('rule')].join('\n');
  return <article data-login-slip={slip.who}>
    <h3>{title}</h3>
    <dl><dt>{t('id')}</dt><dd data-slip-id>{slip.value}</dd><dt>{t('password')}</dt><dd data-slip-password>{slip.password}</dd></dl>
    <p>{loginUrl.replace(/^https?:\/\//,'')}<br/>{t('rule')}</p>
    {chat&&<a className="admin-mini-button" target="_blank" rel="noreferrer" data-sent={opened} onClick={()=>setOpened(true)}
      href={`${chat.whatsapp}?text=${encodeURIComponent(message)}`}><MessageCircle size={16} aria-hidden="true"/> {t(opened?'opened':'send')}</a>}
  </article>;
}

/** Right after an admission: the guardian's login too, in the same box. */
export function GuardianLogin({id,name,phone}:{id:string;name:string;phone:string}){
  const t=useTranslations('accounts.families'),locale=useLocale(),[answer,setAnswer]=useState<FamilyLogin|null>(null),[pending,start]=useTransition();
  if(answer?.login)return <div className="login-slips"><LoginSlip slip={{id,who:'guardian',name,phone,value:answer.login.value,password:answer.login.password}} loginUrl={`${location.origin}/${locale}/login`}/></div>;
  return <>
    {answer?.status!=='has'&&<button type="button" className="admin-mini-button" data-guardian-login disabled={pending}
      onClick={()=>start(async()=>{const [made]=await makeFamilyLogins([id],'guardian').catch(()=>[] as FamilyLogin[]);setAnswer(made||{id,status:'error'})})}>{t('one')}</button>}
    {answer&&<p role="status">{t(answer.status==='has'?'hasOne':answer.status==='phone'?'badPhone':'failed')}</p>}
  </>;
}

/** Makes the missing logins a few at a time and keeps the slips on this screen until it is left. */
export function FamilyLogins({rows,digits,loginUrl,summary}:{rows:Row[];digits:Digits;loginUrl:string;summary:string}){
  const t=useTranslations('accounts.families'),router=useRouter();
  const [slips,setSlips]=useState<Slip[]>([]),[work,setWork]=useState<{done:number;all:number}|null>(null);
  const [missed,setMissed]=useState<{name:string;why:FamilyLogin['status']}[]>([]);
  const number=(value:number)=>formatNumber(value,digits);
  // Two children of one guardian need one login.
  const missing=(who:Who)=>who==='student'?rows.filter(row=>!row.student):rows.filter((row,i)=>!row.guardian&&(!row.phone||rows.findIndex(other=>other.phone===row.phone)===i));
  useEffect(()=>{
    if(!slips.length)return;
    const ask=(event:BeforeUnloadEvent)=>event.preventDefault();
    addEventListener('beforeunload',ask);return ()=>removeEventListener('beforeunload',ask);
  },[slips.length]);
  const make=async(who:Who)=>{
    const list=missing(who);setMissed([]);setWork({done:0,all:list.length});
    for(let at=0;at<list.length;at+=5){
      const part=list.slice(at,at+5);
      const answers=await makeFamilyLogins(part.map(row=>row.id),who).catch(()=>[] as FamilyLogin[]);
      const read=part.map(row=>({row,answer:answers.find(answer=>answer.id===row.id)}));
      setSlips(old=>[...old,...read.flatMap(({row,answer})=>answer?.login?[{id:row.id,who,name:row.name,phone:row.phone,value:answer.login.value,password:answer.login.password}]:[])]);
      setMissed(old=>[...old,...read.flatMap(({row,answer})=>answer?.login||answer?.status==='has'?[]:[{name:row.name,why:answer?.status||'error'}])]);
      setWork({done:at+part.length,all:list.length});
      if(!answers.length)break;
    }
    setWork(null);router.refresh();
  };
  return <>
    <section className="admin-panel"><div className="admin-panel-body family-logins">
      <p><strong>{summary}</strong></p>
      <div className="wa-chips">{(['guardian','student'] as const).map(who=>{const count=missing(who).length;return <button key={who} type="button" className="button button-navy" disabled={!count||!!work}
        data-make-logins={who} onClick={()=>void make(who)}>{count?t(`make.${who}`,{count:number(count)}):t(`all.${who}`)}</button>})}</div>
      {work&&<p role="status">{t('working',{done:number(work.done),all:number(work.all)})} <progress max={work.all||1} value={work.done}/></p>}
      {missed.length>0&&<div className="notice-box" role="alert" data-logins-missed><p>{t('missed')}</p><ul>{missed.map((row,i)=><li key={i}>{row.name}: {t(row.why==='phone'?'badPhone':'failed')}</li>)}</ul></div>}
    </div></section>
    {slips.length>0&&<section className="admin-panel"><div className="admin-panel-head"><h2>{t('slips',{count:number(slips.length)})}</h2>
      <button type="button" className="admin-mini-button" onClick={()=>window.print()}><Printer size={16} aria-hidden="true"/> {t('print')}</button></div>
      <div className="admin-panel-body"><p className="notice-box">{t('once')}</p>
        <div className="login-slips">{slips.map(slip=><LoginSlip key={slip.id+slip.who} slip={slip} loginUrl={loginUrl}/>)}</div></div></section>}
  </>;
}
