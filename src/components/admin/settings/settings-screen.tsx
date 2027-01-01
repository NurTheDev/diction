'use client';
import {useId,useState} from 'react';
import {useTranslations} from 'next-intl';
import {Link} from '@/i18n/navigation';
import type {SocialProof} from '@/schemas/social-proof';
import {SettingsForm,type SettingsValue} from '@/components/admin/site/site-settings-form';
import {ThemeForm} from '@/components/admin/site/theme-form';
import {SocialProofForm} from '@/components/admin/site/social-proof-form';
import {HomeCardsForm} from '@/components/admin/site/home-cards-form';
import {PoliciesForm,type PolicyDraft} from '@/components/admin/site/policies-form';
import type {PolicyKey} from '@/lib/content/policy-text';
import type {HomeCards} from '@/lib/content/home-season';
export type SettingsTab='basic'|'cards'|'contact'|'social'|'logo'|'proof'|'policies';
export function SettingsScreen({values,cards,policies,primary,action,proof,binned,first='basic'}:{values:SettingsValue;cards:HomeCards;policies:Record<PolicyKey,PolicyDraft>;first?:SettingsTab;primary:string;action:string;proof:SocialProof;binned:SocialProof['milestones']}){const t=useTranslations('adminModules'),id=useId(),[tab,setTab]=useState<SettingsTab>(first);const tabs:SettingsTab[]=['basic','cards','contact','social','logo','proof','policies'];return <><div className="admin-settings-nav"><div className="admin-settings-tabs" aria-label={t('settingsDesc')} role="tablist">{tabs.map((key,i)=><button type="button" key={key} role="tab" aria-selected={tab===key} aria-controls={`${id}-${key}`} id={`${id}-tab-${key}`} tabIndex={tab===key?0:-1} onClick={()=>setTab(key)} onKeyDown={e=>{if(e.key!=='ArrowRight'&&e.key!=='ArrowLeft')return;e.preventDefault();const index=(i+(e.key==='ArrowRight'?1:tabs.length-1))%tabs.length;setTab(tabs[index]);document.getElementById(`${id}-tab-${tabs[index]}`)?.focus()}}>{t(key)}</button>)}</div><Link className="admin-mini-button" href="/admin/hero">{t('banner')}</Link></div><p className="admin-help">{t('settingsNote')}</p><section className="admin-panel"><div className="admin-panel-body"><SettingsForm values={values} tab={tab} setTab={setTab} id={id}/><div hidden={tab!=='cards'} role="tabpanel" id={`${id}-cards`} aria-labelledby={`${id}-tab-cards`}><HomeCardsForm initial={cards}/></div><div hidden={tab!=='policies'} role="tabpanel" id={`${id}-policies`} aria-labelledby={`${id}-tab-policies`}><PoliciesForm values={policies}/></div><div hidden={tab!=='logo'}><h2>{t('logo')}</h2><ThemeForm primary={primary} action={action}/></div><div hidden={tab!=='proof'} role="tabpanel" id={`${id}-proof`} aria-labelledby={`${id}-tab-proof`}><SocialProofForm initial={proof} binned={binned}/></div></div></section></>}
