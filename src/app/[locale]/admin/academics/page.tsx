import {redirect} from '@/i18n/navigation';

export const dynamic='force-dynamic';

/* UX-G · The old Academics hub is retired: portal logins live on /admin/accounts, batches on
   /admin/batches, enrollment on /admin/students?enroll=1, and classes on /admin/classes.
   Centre exams and the monthly routine have their own Exams workspace; the duplicate batch-exam
   creation workflow has been removed. */
export default async function AcademicsForward({params}:{params:Promise<{locale:string}>}){
  const {locale}=await params;
  redirect({href:'/admin/classes',locale});
}
