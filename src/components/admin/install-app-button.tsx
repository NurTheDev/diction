'use client';
import {Download,X} from 'lucide-react';
import {useTranslations} from 'next-intl';
import {useEffect,useState} from 'react';

type InstallPrompt=Event&{prompt:()=>Promise<void>};
const DISMISSED='diction_install_dismissed';

/**
 * "Install the dashboard as an app", on phones. Android/Chrome hands us an install prompt; iPhone Safari
 * has none, so there the button shows the two taps instead. Hidden once installed, or once dismissed.
 */
export function InstallAppButton({namespace='adminRedesign.install'}:{namespace?:'adminRedesign.install'|'portalInstall'}={}){
  const t=useTranslations(namespace);
  const [prompt,setPrompt]=useState<InstallPrompt|null>(null);
  const [ios,setIos]=useState(false);
  const [hint,setHint]=useState(false);
  useEffect(()=>{
    if(matchMedia('(display-mode: standalone)').matches||(navigator as {standalone?:boolean}).standalone)return;
    if(localStorage.getItem(DISMISSED))return;
    const offer=(event:Event)=>{event.preventDefault();setPrompt(event as InstallPrompt);};
    const installed=()=>setPrompt(null);
    addEventListener('beforeinstallprompt',offer);
    addEventListener('appinstalled',installed);
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent));
    return ()=>{removeEventListener('beforeinstallprompt',offer);removeEventListener('appinstalled',installed);};
  },[]);
  if(!prompt&&!ios)return null;
  return <div className="pwa-install" role="region" aria-label={t('title')} data-install-app>
    <span className="pwa-install-icon" aria-hidden="true"><Download size={18}/></span>
    <span className="pwa-install-text"><strong>{t('title')}</strong><small>{t('text')}</small></span>
    <button type="button" className="pwa-install-btn" aria-expanded={prompt?undefined:hint}
      onClick={async()=>{if(prompt){await prompt.prompt();setPrompt(null);}else setHint(open=>!open);}}>
      {t('button')}
    </button>
    <button type="button" className="pwa-install-close" aria-label={t('dismiss')}
      onClick={()=>{localStorage.setItem(DISMISSED,'1');setPrompt(null);setIos(false);}}>
      <X size={16} aria-hidden="true"/>
    </button>
    {hint&&<p className="pwa-install-hint" role="status">{t('iosHint')}</p>}
  </div>;
}
