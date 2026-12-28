/** Morning job slots and role gates. No client request or link can grant access: each destination rechecks the live actor. */
import {featureAccess,canWriteScopedExam,type PermissionOverrides} from './individual-permissions';

export type MorningKey='dues'|'visitors'|'absences'|'homework'|'marks'|'tasks'|'callbacks'|'rolls'|'admissions'|'messages';
export type MorningJob={key:MorningKey;count:number;href:string};
export type MorningAccess=Record<MorningKey,boolean>;
export const MORNING_ORDER:MorningKey[]=['callbacks','absences','visitors','rolls','admissions','messages','dues','homework','marks','tasks'];
export function morningAccess(role:string,permissions?:PermissionOverrides):MorningAccess{
 const office=['admin','superadmin','staff'].includes(role);
 const teacher=role==='teacher';
 return {
  dues:office?featureAccess(role,permissions,'payments','write'):teacher&&featureAccess(role,permissions,'payments','write'),
  visitors:office||teacher&&featureAccess(role,permissions,'visitors','write'),
  absences:office?featureAccess(role,permissions,'students','read'):teacher&&featureAccess(role,permissions,'students','read'),
  homework:teacher,
  callbacks:office,admissions:office,messages:office,rolls:office||teacher,
  marks:['admin','superadmin','staff','exam_manager','teacher'].includes(role)&&featureAccess(role,permissions,'centerExams','read')&&canWriteScopedExam(role,permissions),
  tasks:['admin','superadmin','staff','content_editor','exam_manager','teacher'].includes(role),
 };
}
/** Only actual work is linked; never surface a zero-count task as an outstanding job. */
export function pendingMorningJobs(rows:Partial<Record<MorningKey,{count:number;href:string}>>,access:MorningAccess):MorningJob[]{
 return MORNING_ORDER.flatMap(key=>{const row=rows[key];return access[key]&&row&&Number.isSafeInteger(row.count)&&row.count>0&&row.href.startsWith('/')&&!row.href.startsWith('//')?[{key,...row}]:[]});
}
