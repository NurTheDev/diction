import type {Metadata} from 'next';
import {intakeEnabled} from '@/lib/service-status';
export const metadata:Metadata={robots:{index:false,follow:false}};
import {AvailabilityNotice} from '@/components/forms/availability-notice';
import {getTranslations,setRequestLocale} from 'next-intl/server';
import {PublicPageHero} from '@/components/public/page-hero';
import {TrackingForm} from '@/components/forms/tracking-form';
export default async function Tracking({params}:{params:Promise<{locale:string}>}){const {locale}=await params;setRequestLocale(locale);const t=await getTranslations('forms');return <><PublicPageHero scene="track" home={(await getTranslations('pages'))('home')} tag={t('admissionTag')} title={t('trackTitle')} desc={t('trackDesc')}/><section className="intake-section"><div className="wrap">{intakeEnabled()?<TrackingForm/>:<AvailabilityNotice/>}</div></section></>}
