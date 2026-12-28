/** The door of a teacher's visitor calls: checked again on every read and write. */
import 'server-only';
import {getPortalUser} from '@/lib/portal-guard';
import {teacherVisitorMode} from '@/lib/leads/visitor-teachers';

export async function requireTeacherVisitors(mode:'read'|'write'='read'){
  const teacher=await getPortalUser('teacher');
  const own=teacher?await teacherVisitorMode(teacher):'none';
  if(!teacher||own==='none'||(mode==='write'&&own!=='write'))throw Error('UNAUTHORIZED');
  return {teacher,mode:own};
}
