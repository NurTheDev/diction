/** Visitor calls for a teacher: a permission the owner gives, or visitor work the owner has assigned. */
import {featureAccess,type PermissionOverrides} from '@/lib/admin/individual-permissions';
import {WorkTask} from '@/models/WorkTask';

export type VisitorMode='none'|'read'|'write';
/** Visitor work that is still going on. When the owner confirms or removes it, the access ends with it. */
const openVisitorWork={kind:'visitor',archivedAt:{$exists:false},status:{$in:['open','in_progress','blocked']}};

export async function teacherVisitorMode(teacher:{id:string;featurePermissions?:PermissionOverrides}):Promise<VisitorMode>{
  const may=(mode:'read'|'write')=>featureAccess('teacher',teacher.featurePermissions,'visitors',mode);
  if(may('write'))return 'write';
  // A level the owner chose by hand is never widened by a task.
  if(may('read'))return 'read';
  if(teacher.featurePermissions?.visitors==='none')return 'none';
  return await WorkTask.exists({...openVisitorWork,assignee:teacher.id})?'write':'none';
}
