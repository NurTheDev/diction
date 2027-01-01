"use client";
import {useTranslations} from 'next-intl';

export interface SmsSample{studentName:string;message:string}

/** One recipient's fully rendered message, not a placeholder that could hide missing marks. */
export function ResultSmsSample({sample}:{sample?:SmsSample|null}){
  const t=useTranslations('exams');
  return <section className="exam-sms-sample" data-exam-sms-preview aria-label={t('results.previewHeading')}>
    <strong>{t('results.previewHeading')}</strong>
    {sample?<>
      <p className="admin-help">{t('results.previewFor',{student:sample.studentName})}</p>
      <p className="exam-sms-sample-body" data-exam-sms-message>{sample.message}</p>
      <small className="admin-help">{t('results.previewNote')}</small>
    </>:<p className="admin-help" data-exam-sms-empty>{t('results.previewEmpty')}</p>}
  </section>;
}
