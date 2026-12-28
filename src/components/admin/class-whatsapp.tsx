'use client';
import {useActionState,useState,useTransition} from 'react';
import {useTranslations} from 'next-intl';
import {Check,Copy,Download,ExternalLink,MessageCircle} from 'lucide-react';
import {markWhatsappNumber,saveClassWhatsappLink} from '@/actions/class-whatsapp';
import {contactsFile,type ClassNumber,type WhatsappState} from '@/lib/classes/whatsapp-rules';
import {formatDigits,formatNumber,type Digits} from '@/lib/admin/format';

const WHO={all:['student','guardian','other'],student:['student'],guardian:['guardian','other']} as const;
type Who=keyof typeof WHO;

/** Name, numbers, phone file, link: the four steps of a class's WhatsApp group, in the order they are done. */
export function ClassWhatsapp({classId,className,groupName,prefix,numbers,link,digits,canLink,canMark}:{
  classId:string;className:string;groupName:string;prefix:string;numbers:ClassNumber[];link:string;digits:Digits;canLink:boolean;canMark:boolean;
}){
  const t=useTranslations('classWhatsapp');
  const [name,setName]=useState(groupName),[who,setWho]=useState<Who>('all'),[copied,setCopied]=useState('');
  const [marks,setMarks]=useState<Record<string,WhatsappState>>({}),[failed,setFailed]=useState(false),[saving,start]=useTransition();
  const [saved,save,linking]=useActionState(saveClassWhatsappLink,{status:'idle',link});
  const invite=saved.link??link;
  const rows=numbers.filter(row=>(WHO[who] as readonly string[]).includes(row.who)).map(row=>({...row,state:marks[row.number]??row.state}));
  const count=(state:WhatsappState)=>formatNumber(rows.filter(row=>row.state===state).length,digits);
  const usable=rows.filter(row=>row.state!=='no').length;
  const copy=async(key:string,text:string)=>{try{await navigator.clipboard.writeText(text);setCopied(key)}catch{setCopied('')}};
  const mark=(number:string,state:WhatsappState)=>{
    const before=rows.find(row=>row.number===number)?.state??'unknown';
    setFailed(false);setMarks(old=>({...old,[number]:state}));
    start(async()=>{if(!await markWhatsappNumber(number,state).catch(()=>false)){setMarks(old=>({...old,[number]:before}));setFailed(true)}});
  };
  const download=()=>{
    const url=URL.createObjectURL(new Blob([contactsFile(rows,prefix,{student:t('who.student'),guardian:t('who.guardian'),other:t('who.other')})],{type:'text/vcard;charset=utf-8'}));
    const anchor=document.createElement('a');anchor.href=url;anchor.download=`${prefix}.vcf`;anchor.click();
    setTimeout(()=>URL.revokeObjectURL(url),10000);
  };
  const chat=(number:string)=>`https://wa.me/88${number}${invite?`?text=${encodeURIComponent(t('inviteText',{className,link:invite}))}`:''}`;
  return <div className="cw" data-class-whatsapp>
    <section><h3>{t('nameTitle')}</h3>
      <div className="cw-line"><input className="admin-input" value={name} maxLength={100} onChange={event=>{setName(event.target.value);setCopied('')}} aria-label={t('nameTitle')} data-wa-name/>
        <button type="button" className="admin-mini-button" onClick={()=>void copy('name',name)}>{copied==='name'?<Check size={15} aria-hidden="true"/>:<Copy size={15} aria-hidden="true"/>}{t(copied==='name'?'copied':'copy')}</button></div></section>

    <section><h3>{t('numbersTitle')}</h3>
      <fieldset className="cw-who" aria-label={t('numbersTitle')}>{(Object.keys(WHO) as Who[]).map(key=><label key={key}><input type="radio" name="cw-who" checked={who===key} onChange={()=>setWho(key)} data-wa-who={key}/>{t(`choose.${key}`)}</label>)}</fieldset>
      <p className="cw-count" data-wa-count><b data-state="yes">{t('yes')}: {count('yes')}</b><b data-state="unknown">{t('unknown')}: {count('unknown')}</b><b data-state="no">{t('no')}: {count('no')}</b></p>
      <p className="admin-help">{t('numbersHelp')}</p>
      {failed&&<p className="admin-feedback error" role="alert">{t('markFailed')}</p>}
      {rows.length?<ul className="cw-list">{rows.map(row=><li key={row.number} data-wa-number={row.number} data-state={row.state}>
        <div><strong>{row.name}</strong><span>{formatDigits(row.number,digits)}, {t(`who.${row.who}`)}</span></div>
        <div className="cw-mark">
          <a className="admin-mini-button" href={chat(row.number)} target="_blank" rel="noreferrer"><MessageCircle size={15} aria-hidden="true"/>{t(invite?'sendInvite':'check')}</a>
          {canMark&&(['yes','no'] as const).map(state=><button key={state} type="button" className="admin-mini-button" aria-pressed={row.state===state} aria-disabled={saving}
            onClick={()=>mark(row.number,row.state===state?'unknown':state)} data-wa-mark={state}>{t(state)}</button>)}
        </div></li>)}</ul>:<p>{t('nobody')}</p>}</section>

    <section><h3>{t('phoneTitle')}</h3>
      <button type="button" className="button button-navy" onClick={download} disabled={!usable} data-wa-file><Download size={16} aria-hidden="true"/>{t('download',{count:formatNumber(usable,digits)})}</button>
      <ol className="cw-steps"><li>{t('step1')}</li><li>{t('step2',{prefix})}</li><li>{t('step3')}</li></ol>
      <p className="admin-help">{t('limits')}</p></section>

    <section><h3>{t('linkTitle')}</h3><p className="admin-help">{t('linkHelp')}</p>
      {canLink&&<form action={save} className="cw-line"><input type="hidden" name="classId" value={classId}/>
        <input className="admin-input" name="link" key={invite} defaultValue={invite} placeholder="https://chat.whatsapp.com/…" inputMode="url" autoComplete="off" aria-label={t('linkTitle')} data-wa-link/>
        <button className="button button-navy" disabled={linking} data-wa-save>{t('saveLink')}</button></form>}
      {saved.status!=='idle'&&<p className={`admin-feedback ${saved.status==='ok'||saved.status==='removed'?'success':'error'}`} role="status" data-wa-answer={saved.status}>{t(`answer.${saved.status}`)}</p>}
      {invite&&<div className="cw-line"><a className="admin-mini-button" href={invite} target="_blank" rel="noreferrer"><ExternalLink size={15} aria-hidden="true"/>{t('openGroup')}</a>
        <button type="button" className="admin-mini-button" onClick={()=>void copy('link',invite)}>{copied==='link'?<Check size={15} aria-hidden="true"/>:<Copy size={15} aria-hidden="true"/>}{t(copied==='link'?'copied':'copyLink')}</button></div>}</section>
  </div>;
}
