'use client';
import {useTranslations} from 'next-intl';
import {useReportError} from '@/lib/report-error';
export default function ErrorPage({error,reset}:{error:Error;reset:()=>void}){const t=useTranslations('common');useReportError(error);return <section className="plain"><h1>{t('errorTitle')}</h1><button className="button button-navy" onClick={reset}>{t('tryAgain')}</button></section>}
