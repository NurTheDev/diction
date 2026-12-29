'use client';
import {useTranslations} from 'next-intl';
import {usePathname} from '@/i18n/navigation';
import {useSearchParams} from 'next/navigation';

/** Two or three steps for the page you are on. The texts are keyed by address; a page without its own takes its parent's. */
export function AdminHelp(){
  const t=useTranslations('adminWork'),texts=useTranslations('adminHelp').raw('pages') as Record<string,string[]>,params=useSearchParams();
  const path=usePathname().replace(/\/[0-9a-f]{24}(?=\/|$)/g,'/[id]'),kind=path==='/admin/content'?texts[`${path}?kind=${params.get('kind')||'blog'}`]:undefined;
  let at=path;while(!texts[at]&&at.lastIndexOf('/')>0)at=at.slice(0,at.lastIndexOf('/'));
  const steps=kind||(at==='/admin'&&path!==at?undefined:texts[at])||t.raw('helpSteps') as string[];
  return <details className="admin-help-panel"><summary className="admin-mini-button">{t('help')}</summary><div className="admin-help-popover"><h2>{t('helpTitle')}</h2><ol data-admin-help>{steps.map(step=><li key={step}>{step}</li>)}</ol></div></details>;
}
