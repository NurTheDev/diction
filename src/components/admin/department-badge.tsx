import {useTranslations} from 'next-intl';
import {isStudentGroup} from '@/lib/exams/subject-groups';

/** The department a period is for, when it is not for the whole class. No "use client": server pages draw it too. */
export function DepartmentBadge({group}:{group:string}){
  const groups=useTranslations('exams.groups');
  return isStudentGroup(group)?<em className="rt-dept" data-department={group}>{groups(group)}</em>:null;
}
