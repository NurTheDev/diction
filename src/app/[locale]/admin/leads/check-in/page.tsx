import {redirect} from '@/i18n/navigation';

export const dynamic='force-dynamic';

/* The front-desk form was a second "New visitor" box (owner's decision, 2027-01-01); old links open the real one. */
export default async function CheckInForward({params}:{params:Promise<{locale:string}>}){
  const {locale}=await params;
  redirect({href:'/admin/leads?new=1',locale});
}
