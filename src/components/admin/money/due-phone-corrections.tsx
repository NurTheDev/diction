import {Link} from '@/i18n/navigation';
import {getTranslations} from 'next-intl/server';
import {formatDate,formatDigits,formatNumber,type Digits} from '@/lib/admin/format';
import type {DueFollowUpFamily} from '@/lib/center/due-follow-ups';

/** Uncallable debt stays on the worklist, but not among calls or claims. */
export async function DuePhoneCorrections({families,digits,language,canViewStudents,canEditStudents}:{
  families:DueFollowUpFamily[];digits:Digits;language:'bn'|'en';canViewStudents:boolean;canEditStudents:boolean;
}){
  if(!families.length)return null;
  const [t,c]=await Promise.all([getTranslations('dues.followUp'),getTranslations('common')]);
  return <section className="due-phone-correction" id="due-phone-correction" data-due-phone-correction aria-labelledby="due-phone-correction-title">
    <div className="due-phone-correction-head">
      <h3 id="due-phone-correction-title">{t('phoneCorrectionTitle',{count:formatNumber(families.length,digits)})}</h3>
      <p>{t('phoneCorrectionHelp')}</p>
    </div>
    <ul>{families.map(family=>{
      // Invalid/missing numbers are intentionally never grouped with another student.
      const person=family.members[0];
      if(!person)return null;
      return <li key={person.id} data-due-phone-fix={person.id}>
        <div className="due-phone-correction-person">
          <strong>{person.name}</strong>
          <span>{c('currency')}{formatNumber(person.total,digits)}</span>
        </div>
        <span className="due-phone-correction-meta">{formatDigits(person.studentId,digits)} · {person.guardianPhone.trim()?t('invalidPhone'):t('missingPhone')}</span>
        {person.contact&&<span className="due-phone-correction-meta">{t('lastContact',{date:formatDate(person.contact.at,digits,language)})} · {t(`outcomes.${person.contact.outcome}`)}</span>}
        {canEditStudents?<Link className="admin-mini-button" href={`/admin/students/${person.id}?edit=1`} data-due-phone-edit>{t('editGuardianPhone')}</Link>
          :canViewStudents?<><Link className="admin-mini-button" href={`/admin/students/${person.id}`} data-due-phone-view>{t('viewStudent')}</Link><small>{t('askStudentEditor')}</small></>
            :<small>{t('askStudentEditor')}</small>}
      </li>;
    })}</ul>
  </section>;
}
