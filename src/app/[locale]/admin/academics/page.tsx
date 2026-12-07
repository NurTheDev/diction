import {redirect} from '@/i18n/navigation';

export const dynamic='force-dynamic';

/* UX-G · The four-door Academics hub is retired: portal logins live on /admin/accounts, batches and
   portal exams on /admin/batches, enrollment on /admin/students?enroll=1, and classes on /admin/classes. */
export default async function AcademicsForward({params}:{params:Promise<{locale:string}>}){
  const {locale}=await params;
  redirect({href:'/admin/classes',locale});
}
