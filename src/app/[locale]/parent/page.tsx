import {redirect} from 'next/navigation';
import {getTranslations,getMessages} from 'next-intl/server';
import {NextIntlClientProvider} from 'next-intl';
import {PushCard} from '@/components/push/push-card';
import {pickedMessages} from '@/i18n/client-namespaces';
import {getPortalUser} from '@/lib/portal-guard';
import {portalLearnerViews} from '@/lib/academic-read';
import {Learner,PortalHero} from '@/components/portal/learner';
import {PortalHomeShortcuts} from '@/components/portal/home-shortcuts';
import {HomeNotices} from '@/components/portal/home-notices';
import {ClassGroupJoin} from '@/components/portal/class-group-join';
import {TodayBriefing} from '@/components/admin/home/today-briefing';
import {ParentHomeDues} from '@/components/fees/parent-home-dues';
import {aiStatus} from '@/lib/ai';
import {dashboardDigits} from '@/lib/admin/digits';
import {buildFamilyBriefing} from '@/lib/admin/briefing';
import {homeworkToHandIn} from '@/lib/homework/data';
import {familyBriefingData} from '@/lib/portal/family-briefing';
import {childAcademics} from '@/lib/portal/student-pulse';
import {latestPortalNotices} from '@/lib/portal/portal-notices';
import {LeaveBox} from '@/components/family/leave-box';
import {LessonList} from '@/components/family/lesson-list';
import {dhakaDay} from '@/lib/admin/today';
import {comingLeaves} from '@/lib/family/leave';
import {lessonsForStudents} from '@/lib/lessons/data';
import {pendingParentCallback} from '@/lib/portal/parent-callback';
import {getPublicSettings} from '@/lib/content/settings';
export const dynamic='force-dynamic';

/** Parent home: money and the office first, then a card for each child, then every page as a small tile. */
export default async function Parent({params}:{params:Promise<{locale:string}>}){
  const {locale}=await params;
  const user=await getPortalUser('parent');
  if(!user)redirect(`/${locale}/login?callbackUrl=/${locale}/parent`);
  const language=locale==='en'?'en':'bn',self={id:user.id,role:user.role};
  const [t,views,digits,family,site,callbackPending,notices]=await Promise.all([
    getTranslations('academic'),portalLearnerViews(self,locale),dashboardDigits(user.id),
    familyBriefingData(self,locale).catch(()=>null),getPublicSettings(locale),
    pendingParentCallback(user.id).catch(()=>false),latestPortalNotices(self,locale,3).catch(()=>[]),
  ]);
  const ids=views.map(view=>view.id),today=dhakaDay();
  const [academics,homework,leaves,lessons]=await Promise.all([
    Promise.all(views.map(view=>childAcademics(view.id,language).catch(()=>null))),
    homeworkToHandIn(ids,locale).catch(()=>0),comingLeaves(ids).catch(()=>[]),lessonsForStudents(ids,locale,7).catch(()=>null),
  ]);
  const callbackMessages=pickedMessages(await getMessages(),['parentCallback']),familyMessages=pickedMessages(await getMessages(),['familyClass','common']);
  // Fees have their own card right here, so the list below says only what else is coming.
  const next=buildFamilyBriefing({base:'/parent',homework,examsSoon:family?.examsSoon});
  return <div className="portal-home portal-home--parent">
    <PortalHero title={t('parentPortal')} name={user.name} facts={views.map(view=>view.name).join(', ')} home/>
    <section className="portal-area"><div className="wrap portal-container">
      <NextIntlClientProvider messages={callbackMessages}>
        <ParentHomeDues locale={locale} children={views.map(view=>({id:view.id,name:view.name}))} dues={family} phone={site.phone} callbackPending={callbackPending}/>
      </NextIntlClientProvider>
      <ClassGroupJoin user={self} locale={locale}/>
      {next.length>0&&<TodayBriefing namespace="portalBriefing" digits={digits} items={next}/>}
      {views.length?views.map((view,i)=><Learner key={view.id} view={view} locale={locale} academics={academics[i]}>
        <LessonList latest lessons={lessons?.get(view.id)||[]} locale={locale} href={`/parent/lessons?student=${view.id}`}/>
        <NextIntlClientProvider messages={familyMessages}><LeaveBox student={view.id} name={view.name} today={today} leaves={leaves.filter(leave=>leave.student===view.id)}/></NextIntlClientProvider>
      </Learner>)
        :<div className="portal-card"><p className="portal-empty">{t('noChildren')}</p></div>}
      <PortalHomeShortcuts role="parent" counts={{homework}} hidden={aiStatus().ready?[]:['ai']}/>
      {notices.length>0&&<HomeNotices items={notices} allHref="/parent/notices" digits={digits} language={language}/>}
      <PushCard locale={locale} audience="parent"/>
    </div></section>
  </div>;
}
