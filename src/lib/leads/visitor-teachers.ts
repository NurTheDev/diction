/** Visitor calls for a teacher: a permission the owner gives, or visitor work the owner has assigned. */
import {featureAccess,type PermissionOverrides} from '@/lib/admin/individual-permissions';
import {CenterSettings} from '@/models/CenterRecords';
import {User} from '@/models/User';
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
/** Teachers a phone call can be given to: the ones who may write its result. */
export async function visitorTeachers():Promise<{id:string;name:string}[]>{
  const settings=await CenterSettings.findOne({}).select('disabledRoles').lean<{disabledRoles?:string[]}|null>();
  if(settings?.disabledRoles?.includes('teacher'))return [];
  const working=await WorkTask.distinct('assignee',openVisitorWork);
  const rows=await User.find({role:'teacher',active:true,mustChangePassword:{$ne:true},
    $or:[{'featurePermissions.visitors':'write'},{_id:{$in:working},'featurePermissions.visitors':{$nin:['none','read']}}]})
    .select('name').sort({name:1}).lean<{_id:unknown;name:string}[]>();
  return rows.map(row=>({id:String(row._id),name:row.name}));
}
