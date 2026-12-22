import 'server-only';
import {getFeaturePermission} from '@/lib/admin/guard';

/** Admit from a running trial: anyone with Students write. Admit a visitor directly: the admins, as for any new student. */
export async function mayAdmit(role:string):Promise<{trial:boolean;direct:boolean}>{
  const writer=await getFeaturePermission('students','write');
  return {trial:!!writer&&['admin','superadmin','staff'].includes(writer.role),direct:role==='admin'||role==='superadmin'};
}
