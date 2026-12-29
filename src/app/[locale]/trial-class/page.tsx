import {intakeEnabled} from '@/lib/service-status';
import {AvailabilityNotice} from '@/components/forms/availability-notice';
import {getTranslations,setRequestLocale} from 'next-intl/server';
import type {Metadata} from 'next';
import {TAUGHT_GRADES} from '@/lib/classes/class-catalog';
import {TrialRequestForm} from '@/components/forms/trial-request-form';
import {PublicPageHero} from '@/components/public/page-hero';
export async function generateMetadata({params}:{params:Promise<{locale:string}>}):Promise<Metadata>{const {locale}=await params;const t=await getTranslations({locale,namespace:'forms'});return {title:t('trialTag'),description:t('trialDesc')};}
/** `?grade=7` comes from the class picker, so the class is already filled in. */
export default async function Trial({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{grade?:string}>}){const [{locale},{grade}]=await Promise.all([params,searchParams]);setRequestLocale(locale);const t=await getTranslations('forms');return <><PublicPageHero scene="trial" home={(await getTranslations('pages'))('home')} tag={t('trialTag')} title={t('trialTitle')} desc={t('trialDesc')}/><section className="intake-section"><div className="wrap">{intakeEnabled()?<TrialRequestForm grade={TAUGHT_GRADES.find(value=>value===grade)}/>:<AvailabilityNotice/>}</div></section></>}
