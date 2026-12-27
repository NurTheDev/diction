import {WorkflowGuide} from "@/components/admin/workflow-guide";
import {requireAdminPage} from '@/lib/admin/guard';
import {pageNumber} from '@/lib/admin/helpers';
import {NoticeLibrary} from '@/components/portal-notices/notice-library';
import {AiDraft} from '@/components/admin/ai-draft';
export const dynamic='force-dynamic';
export default async function Notices({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{page?:string;new?:string}>}){const user=await requireAdminPage();return <><WorkflowGuide kind="batchNotice"/><AiDraft/><NoticeLibrary user={user as typeof user & {role:'admin'|'superadmin'}} locale={(await params).locale} page={pageNumber((await searchParams).page)} adding={(await searchParams).new==='1'}/></>}
