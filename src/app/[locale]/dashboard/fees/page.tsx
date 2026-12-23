import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {getPortalUser} from '@/lib/portal-guard';
import {FamilyDues} from '@/components/fees/family-dues';
export const metadata:Metadata={robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
export default async function Fees({params}:{params:Promise<{locale:string}>}){const {locale}=await params,user=await getPortalUser('student');if(!user)redirect(`/${locale}/login`);return <FamilyDues user={{id:user.id,role:user.role,name:user.name}}/>}
