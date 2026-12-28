'use client';
import {Fragment,useState,useTransition} from 'react';
import {useLocale,useTranslations} from 'next-intl';
import {useRouter} from '@/i18n/navigation';
import {Check,ClipboardPaste,Copy,Download,ExternalLink,MessageCircle,Pencil,Send} from 'lucide-react';
import {markWhatsappNumber,saveWhatsappLink,saveWhatsappName,saveWhatsappSplit,type WhatsappLinkReply} from '@/actions/class-whatsapp';
import type {WhatsappGroup} from '@/lib/classes/class-whatsapp';
import {contactsFile,groupInvite,groupLabel,whatsappShare,type WhatsappLabels,type WhatsappState} from '@/lib/classes/whatsapp-rules';
import {formatDigits,formatNumber,type Digits} from '@/lib/admin/format';

const WHO={all:['student','guardian','other'],student:['student'],guardian:['guardian','other']} as const;
type Who=keyof typeof WHO;
type Marks=Record<string,WhatsappState>;
const keyOf=(group:WhatsappGroup)=>`${group.classId}-${group.shift||'all'}${group.group&&`-${group.group}`}`;

/** Copies a text and says so on the button itself. */
function CopyButton({text,label,mark}:{text:string;label:string;mark:string}){
  const t=useTranslations('classWhatsapp'),[done,setDone]=useState(false);
  return <button type="button" className="admin-mini-button" data-wa-copy={mark} onClick={async()=>{
    try{await navigator.clipboard.writeText(text);setDone(true);setTimeout(()=>setDone(false),2000)}catch{setDone(false)}}}>
    {done?<Check size={15} aria-hidden="true"/>:<Copy size={15} aria-hidden="true"/>}{done?t('copied'):label}</button>;
}

/** Contacts once for everybody, then a name, a search word and a link for each group, then the messages. */
export function WhatsappGroups({groups,year,labels,digits,canLink,canMark,notices}:{
  groups:WhatsappGroup[];year:string;labels:WhatsappLabels;digits:Digits;canLink:boolean;canMark:boolean;notices:{id:string;title:string;text:string}[];
}){
  const t=useTranslations('classWhatsapp');
  const [who,setWho]=useState<Who>('all'),[marks,setMarks]=useState<Marks>({}),[links,setLinks]=useState<Record<string,string>>({});
  const linkOf=(group:WhatsappGroup)=>links[keyOf(group)]??group.link;
  const rowsOf=(group:WhatsappGroup)=>group.numbers.filter(row=>(WHO[who] as readonly string[]).includes(row.who)).map(row=>({...row,state:marks[row.number]??row.state}));
  const made=groups.filter(linkOf),people=new Set(groups.flatMap(group=>rowsOf(group).filter(row=>row.state!=='no').map(row=>row.number))).size;
  const download=()=>{
    const text=contactsFile(groups.map(group=>({prefix:group.prefix,rows:rowsOf(group)})),{student:t('who.student'),guardian:t('who.guardian'),other:t('who.other')});
    const url=URL.createObjectURL(new Blob([text],{type:'text/vcard;charset=utf-8'})),anchor=document.createElement('a');
    anchor.href=url;anchor.download=`Diction-WhatsApp-${groups[0]?.prefix.slice(-2)??''}.vcf`;anchor.click();
    setTimeout(()=>URL.revokeObjectURL(url),10000);
  };
  return <div className="wa" data-whatsapp-groups>
    <p className="wa-progress" data-wa-made={made.length}><progress max={groups.length||1} value={made.length} aria-label={t('madeLabel')}/>
      <strong>{t('made',{made:formatNumber(made.length,digits),all:formatNumber(groups.length,digits)})}</strong></p>

    <section className="admin-panel"><div className="admin-panel-head"><h2>{t('phoneTitle')}</h2></div><div className="admin-panel-body">
      <p>{t('phoneHelp')}</p>
      <fieldset className="cw-who" aria-label={t('whoLabel')}>{(Object.keys(WHO) as Who[]).map(key=><label key={key}><input type="radio" name="cw-who" checked={who===key} onChange={()=>setWho(key)} data-wa-who={key}/>{t(`choose.${key}`)}</label>)}</fieldset>
      <button type="button" className="button button-navy" onClick={download} disabled={!people} data-wa-file><Download size={16} aria-hidden="true"/>{t('download',{count:formatNumber(people,digits)})}</button>
    </div></section>

    <section className="admin-panel"><div className="admin-panel-head"><h2>{t('groupsTitle')}</h2></div><div className="admin-panel-body">
      <ol className="cw-steps"><li>{t('step1')}</li><li>{t('step2')}</li><li>{t('step3')}</li></ol>
      <ul className="wa-list">{groups.map((group,at)=><Fragment key={keyOf(group)}>
        {canLink&&group.canSplit&&groups[at-1]?.classId!==group.classId&&<SplitChoice classId={group.classId} split={group.split} name={group.className} help={groups.findIndex(row=>row.canSplit)===at}/>}
        <GroupRow group={group} link={linkOf(group)} rows={rowsOf(group)} year={year} labels={labels} digits={digits} canLink={canLink} canMark={canMark}
        onLink={link=>setLinks(old=>({...old,[keyOf(group)]:link}))} onMark={(number,state)=>setMarks(old=>({...old,[number]:state}))}/></Fragment>)}</ul>
      <p className="admin-help">{t('limits')}</p>
    </div></section>

    <Messages groups={made.map(group=>({key:keyOf(group),name:group.name,link:linkOf(group)}))} notices={notices}/>
  </div>;
}

/** Class 9 and up: one group for everybody, or one for Science, Commerce and Arts each. */
function SplitChoice({classId,split,name,help}:{classId:string;split:boolean;name:string;help:boolean}){
  const t=useTranslations('classWhatsapp'),router=useRouter(),[failed,setFailed]=useState(false),[busy,start]=useTransition();
  return <li className="wa-split"><label><input type="checkbox" checked={busy?!split:split} disabled={busy} data-wa-split={classId}
    onChange={event=>{const on=event.target.checked;start(async()=>{const ok=await saveWhatsappSplit(classId,on).catch(()=>false);setFailed(!ok);if(ok)router.refresh()})}}/>
    <span><strong>{t('split',{className:name})}</strong>{help&&<small>{t('splitHelp')}</small>}</span></label>
    {failed&&<p className="admin-feedback error" role="alert">{t('markFailed')}</p>}</li>;
}

/** The name people read, and a pencil to change it. */
function GroupName({group,usual,counts,canEdit}:{group:WhatsappGroup;usual:string;counts:string;canEdit:boolean}){
  const t=useTranslations('classWhatsapp'),router=useRouter(),[text,setText]=useState<string|null>(null),[failed,setFailed]=useState(false),[busy,start]=useTransition();
  const save=(name:string)=>start(async()=>{
    const ok=await saveWhatsappName(group.classId,group.shift,group.group,name).catch(()=>false);
    setFailed(!ok);if(ok){setText(null);router.refresh()}
  });
  if(text!==null)return <form className="wa-name" onSubmit={event=>{event.preventDefault();save(text.trim()===usual?'':text)}}>
    <input className="admin-input" autoFocus value={text} maxLength={100} onChange={event=>setText(event.target.value)} aria-label={t('nameOf',{className:group.label})} data-wa-name-input/>
    <span className="cw-line"><button className="admin-mini-button" disabled={busy} data-wa-name-save>{t('saveName')}</button>
      <button type="button" className="admin-mini-button" onClick={()=>{setText(null);setFailed(false)}}>{t('keep')}</button>
      {group.ownName&&<button type="button" className="admin-mini-button" disabled={busy} onClick={()=>save('')} data-wa-name-usual>{t('usualName')}</button>}</span>
    {failed&&<p className="admin-feedback error" role="alert">{t('markFailed')}</p>}</form>;
  return <div className="wa-name"><strong data-wa-name>{group.name}{canEdit&&<button type="button" className="wa-pencil" onClick={()=>setText(group.ownName||usual)} aria-label={t('editName',{className:group.label})} title={t('editName',{className:group.label})} data-wa-name-edit><Pencil size={15} aria-hidden="true"/></button>}</strong>
    <span>{group.ownName&&`${group.label}: `}{counts}</span></div>;
}

function GroupRow({group,link,rows,year,labels,digits,canLink,canMark,onLink,onMark}:{group:WhatsappGroup;link:string;rows:WhatsappGroup['numbers'];year:string;labels:WhatsappLabels;digits:Digits;
  canLink:boolean;canMark:boolean;onLink:(link:string)=>void;onMark:(number:string,state:WhatsappState)=>void}){
  const t=useTranslations('classWhatsapp'),locale=useLocale();
  const usual=t('defaultName',{className:group.label,year});
  const [typed,setTyped]=useState(''),[changing,setChanging]=useState(false),[reply,setReply]=useState<WhatsappLinkReply|null>(null),[failed,setFailed]=useState(false),[busy,start]=useTransition();
  const save=(text:string)=>start(async()=>{
    const answer=await saveWhatsappLink(group.classId,group.shift,group.group,text).catch(():WhatsappLinkReply=>({status:'error'}));
    setReply(answer);
    if(answer.link!==undefined){onLink(answer.link);setTyped('');setChanging(false)}
  });
  // A pasted link saves itself.
  const take=(text:string)=>{setTyped(text);setReply(null);if(groupInvite(text))save(text)};
  const mark=(number:string,before:WhatsappState,state:WhatsappState)=>{
    setFailed(false);onMark(number,state);
    start(async()=>{if(!await markWhatsappNumber(number,state).catch(()=>false)){onMark(number,before);setFailed(true)}});
  };
  const chat=(number:string)=>`https://wa.me/88${number}${link?`?text=${encodeURIComponent(t('inviteText',{className:group.name,link}))}`:''}`;
  const ok=reply?.status==='ok'||reply?.status==='removed';
  return <li id={`wa-${keyOf(group)}`} data-wa-group={keyOf(group)} data-made={!!link}>
    <GroupName group={group} usual={usual} canEdit={canLink} counts={t('counts',{students:formatNumber(group.students,digits),numbers:formatNumber(rows.length,digits)})}/>
    <div className="wa-make">
      {link&&!changing?<>
        <span className="wa-ready"><Check size={16} aria-hidden="true"/>{t(group.shared&&link===group.link?'sharedReady':'ready')}</span>
        <a className="admin-mini-button" href={link} target="_blank" rel="noreferrer"><ExternalLink size={15} aria-hidden="true"/>{t('openGroup')}</a>
        <CopyButton text={link} label={t('copyLink')} mark="link"/>
        {canLink&&<button type="button" className="admin-mini-button" onClick={()=>setChanging(true)} data-wa-change>{t('change')}</button>}
      </>:<>
        <CopyButton text={group.ownName||usual} label={t('copyName')} mark="name"/>
        <CopyButton text={group.prefix} label={group.prefix} mark="word"/>
        {canLink&&<span className="wa-paste"><input className="admin-input" value={typed} onChange={event=>take(event.target.value)} readOnly={busy} placeholder={t('pasteHere')}
            inputMode="url" autoComplete="off" aria-label={t('linkOf',{className:group.name})} data-wa-link/>
          <button type="button" className="admin-mini-button" onClick={async()=>{try{take(await navigator.clipboard.readText())}catch{setReply({status:'invalid'})}}}><ClipboardPaste size={15} aria-hidden="true"/>{t('paste')}</button></span>}
        {changing&&<><button type="button" className="admin-mini-button" onClick={()=>{setChanging(false);setTyped('');setReply(null)}}>{t('keep')}</button>
          <button type="button" className="admin-mini-button" disabled={busy} onClick={()=>save('')} data-wa-remove>{t('remove')}</button></>}
      </>}
    </div>
    {(reply||typed&&!busy&&!groupInvite(typed))&&<p className={`admin-feedback ${ok?'success':'error'}`} role="status" data-wa-answer={reply?.status||'invalid'}>
      {t(`answer.${reply?.status||'invalid'}`,{className:reply?.other?groupLabel((locale==='en'&&reply.other.name.en)||reply.other.name.bn,reply.other.shift,reply.other.group,labels):''})}</p>}
    {!!rows.length&&<details className="wa-numbers"><summary>{t('numbersTitle')}</summary>
      <p className="admin-help">{t('numbersHelp')}</p>
      {failed&&<p className="admin-feedback error" role="alert">{t('markFailed')}</p>}
      <ul className="cw-list">{rows.map(row=><li key={row.number} data-wa-number={row.number} data-state={row.state}>
        <div><strong>{row.name}</strong><span>{formatDigits(row.number,digits)}, {t(`who.${row.who}`)}</span></div>
        <div className="cw-mark">
          <a className="admin-mini-button" href={chat(row.number)} target="_blank" rel="noreferrer"><MessageCircle size={15} aria-hidden="true"/>{t(link?'sendInvite':'check')}</a>
          {canMark&&(['yes','no'] as const).map(state=><button key={state} type="button" className="admin-mini-button" aria-pressed={row.state===state} aria-disabled={busy}
            onClick={()=>mark(row.number,row.state,row.state===state?'unknown':state)} data-wa-mark={state}>{t(state)}</button>)}
        </div></li>)}</ul></details>}
  </li>;
}

const READY=['closed','exam','fee','meeting','result'] as const;
/** One text for the groups: from a class notice or a ready sentence, then WhatsApp opens with it written. */
function Messages({groups,notices}:{groups:{key:string;name:string;link:string}[];notices:{id:string;title:string;text:string}[]}){
  const t=useTranslations('classWhatsapp');
  const [text,setText]=useState(''),[sent,setSent]=useState<string[]>([]);
  const write=(next:string)=>{setText(next);setSent([])};
  return <section className="admin-panel" data-wa-messages><div className="admin-panel-head"><h2>{t('messageTitle')}</h2></div><div className="admin-panel-body wa-message">
    <div className="wa-chips">{READY.map(key=><button key={key} type="button" className="admin-mini-button" onClick={()=>write(t(`readyText.${key}`))} data-wa-ready={key}>{t(`readyName.${key}`)}</button>)}</div>
    {!!notices.length&&<label>{t('fromNotice')}<select className="admin-input" value="" onChange={event=>{const notice=notices.find(row=>row.id===event.target.value);if(notice)write(notice.text)}} data-wa-notice>
      <option value="">{t('chooseNotice')}</option>{notices.map(row=><option key={row.id} value={row.id}>{row.title}</option>)}</select></label>}
    <label>{t('messageLabel')}<textarea className="admin-input" rows={6} maxLength={3000} value={text} onChange={event=>write(event.target.value)} data-wa-text/></label>
    {text.trim()?<>
      <div className="cw-line"><a className="button button-navy" href={whatsappShare(text)} target="_blank" rel="noreferrer" data-wa-send><Send size={16} aria-hidden="true"/>{t('send')}</a>
        <CopyButton text={text} label={t('copy')} mark="message"/></div>
      {!!groups.length&&<><p className="admin-help">{t('oneByOne')}</p><div className="wa-chips">{groups.map(group=><a key={group.key} className="admin-mini-button" data-sent={sent.includes(group.key)} href={group.link} target="_blank" rel="noreferrer"
        onClick={()=>{void navigator.clipboard?.writeText(text).catch(()=>{});setSent(old=>[...old,group.key])}}>{sent.includes(group.key)&&<Check size={15} aria-hidden="true"/>}{group.name}</a>)}</div></>}
    </>:<p className="admin-help">{t('writeFirst')}</p>}
    <p className="notice-box">{t('community')}</p>
  </div></section>;
}
