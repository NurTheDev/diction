import { PageScene } from "@/components/public/page-scene";
import {createHash} from 'node:crypto';
import {getTranslations,getMessages} from 'next-intl/server';
import {NextIntlClientProvider} from 'next-intl';
import {pickedMessages} from '@/i18n/client-namespaces';
import {LeadTrial} from '@/models/LeadTrial';
import {OPEN_TRIAL} from '@/lib/leads/trial-program-rules';
import {Lead} from '@/models/Lead';
import {connectDB} from '@/lib/db';
import {TrialFeedbackForm} from '@/components/public/trial-feedback-form';
import {dhakaDay} from '@/lib/admin/today';
export const dynamic='force-dynamic';
export const metadata={robots:{index:false,follow:false}};
export default async function FeedbackPage({params}:{params:Promise<{token:string}>}){
  const {token}=await params,t=await getTranslations('trialProgram');
  if(!/^[\w-]{43}$/.test(token))return <main className="plain wrap"><h1>{t('feedbackTitle')}</h1><p>{t('linkUnavailable')}</p></main>;
  await connectDB();
  const trial=await LeadTrial.findOne({feedbackTokenHash:createHash('sha256').update(token).digest('hex'),feedbackExpiresAt:{$gt:new Date()},status:{$in:OPEN_TRIAL}})
    .select('lead days.date days.present days.selfFeedback').lean<{_id:unknown;lead:unknown;days:{date:string;present:boolean|null;selfFeedback:unknown}[]}|null>();
  const available=trial&&await Lead.exists({_id:trial.lead,trialProgram:trial._id});
  const today=dhakaDay();
  return <NextIntlClientProvider messages={pickedMessages(await getMessages(),['trialProgram'])}><main className="plain page-ground trial-public"><h1>{t('feedbackTitle')}</h1>
    <p>{t('feedbackIntro')}</p>
    {!available?<p>{t('linkUnavailable')}</p>:trial!.days.map(day=><section className="admin-panel" key={day.date}><div className="admin-panel-body"><h2>{day.date}</h2>
      {day.selfFeedback?<p>{t('feedbackReceived')}</p>:day.date>today?<p>{t('futureDay')}</p>:day.present!==true?<p>{t('waitingAttendance')}</p>:
        <TrialFeedbackForm token={token} date={day.date}/>}
    </div></section>)}
  <PageScene name="trial" /></main></NextIntlClientProvider>;
}
