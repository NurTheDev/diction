import {WorkflowGuide} from "@/components/admin/workflow-guide";
import {requireAdminPage} from '@/lib/admin/guard';
import {pageNumber} from '@/lib/admin/helpers';
import {MaterialLibrary} from '@/components/materials/material-library';
import { AdminSectionTabs } from "@/components/admin/section-tabs";
export const dynamic='force-dynamic';
export default async function Materials({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{page?:string;new?:string}>}){const user=await requireAdminPage();const {locale}=await params;return (
    <>
      <AdminSectionTabs section="learning" role={user.role} pathname="/admin/materials" />
      <WorkflowGuide kind="materials" />
      <MaterialLibrary user={user as typeof user & {role:'admin'|'superadmin'}} locale={locale} page={pageNumber((await searchParams).page)} adding={(await searchParams).new==='1'}/>
    </>
  );}
