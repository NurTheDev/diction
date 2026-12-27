import {permitted} from '@/components/admin/nav-items';
import type {PermissionOverrides} from './individual-permissions';

const ADMINS=['admin','superadmin'];
/**
 * What the desk starts most often, in that order. "+ New" shows it on every admin page.
 * `nav` is the menu key whose permission decides; `roles` is there when the page itself is stricter.
 */
export const QUICK_ACTIONS:readonly {key:string;href:string;nav:string;roles?:readonly string[]}[]=[
  {key:'student',href:'/admin/students?new=1',nav:'centerStudents'},
  {key:'fee',href:'/admin/students/collect',nav:'centerDailyCash'},
  {key:'visitor',href:'/admin/leads?new=1',nav:'leads'},
  {key:'attendance',href:'/admin/students/attendance',nav:'attendance'},
  {key:'exam',href:'/admin/center-exams?new=1',nav:'centerExams'},
  {key:'notice',href:'/admin/portal-notices?new=1',nav:'portalNotices',roles:ADMINS},
  {key:'pdf',href:'/admin/materials?new=1',nav:'materials',roles:ADMINS},
  {key:'sms',href:'/admin/sms',nav:'sms'},
];
export const quickActionsFor=(role:string,permissions?:PermissionOverrides)=>
  QUICK_ACTIONS.filter(action=>permitted(action.nav,role,permissions)&&(!action.roles||action.roles.includes(role)));

/** Opens the one find-anything box, from any button: with words already typed, or to pick something new. */
export const FIND_EVENT='admin:find';
export type FindRequest={query?:string;create?:boolean};
export const openFinder=(detail:FindRequest={})=>window.dispatchEvent(new CustomEvent<FindRequest>(FIND_EVENT,{detail}));
