import {redirect} from '@/i18n/navigation';
import {listHref} from '@/lib/admin/form-box-href';

/** A class has one page now, under Classes. Old links and bookmarks land there with what they asked for. */
export default async function OldClassAddress({params,searchParams}:{params:Promise<{locale:string;id:string}>;searchParams:Promise<Record<string,string|undefined>>}){
  const {locale,id}=await params,query=await searchParams;
  return redirect({href:listHref(`/admin/classes/${encodeURIComponent(id)}`,query),locale});
}
