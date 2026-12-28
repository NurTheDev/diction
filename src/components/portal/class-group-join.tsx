import {getTranslations} from 'next-intl/server';
import {MessageCircle} from 'lucide-react';
import {shiftLabelsOf} from '@/lib/classes/class-shared';
import {familyWhatsappGroups} from '@/lib/classes/class-whatsapp';
import {portalResultStudents} from '@/lib/exams/student-results';

/** One button for each class group the office has opened. Without a group, nothing is drawn. */
export async function ClassGroupJoin({user,locale}:{user:{id:string;role:string};locale:string}){
  const labels=shiftLabelsOf(await getTranslations('classAdmin'));
  const groups=await portalResultStudents(user).then(rows=>familyWhatsappGroups(rows.map(row=>row.id),locale,labels)).catch(()=>[]);
  if(!groups.length)return null;
  const t=await getTranslations('classWhatsapp');
  return <div className="class-group-join" data-class-group-join>{groups.map(group=><a key={group.link} href={group.link} target="_blank" rel="noreferrer">
    <MessageCircle size={22} aria-hidden="true"/><span><strong>{t('joinTitle',{className:group.name})}</strong><small>{t('joinHelp')}</small></span></a>)}</div>;
}
