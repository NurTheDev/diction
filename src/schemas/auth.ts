import {z} from 'zod';
export const loginSchema=z.object({identifier:z.string().trim().min(3).max(254),password:z.string().min(8).max(128),code:z.string().trim().max(20).optional().default('')});
/** Roles that may turn on two-step sign-in (roadmap #39): the office, never a portal login. */
export const twoFactorRoles=['superadmin','admin','staff','content_editor','exam_manager'] as const;
export const roles=['superadmin','admin','staff','content_editor','exam_manager','teacher','student','parent'] as const;
