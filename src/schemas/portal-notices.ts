import {z} from 'zod';
import {idSchema} from './admin';
const optional=(max:number)=>z.string().trim().max(max).optional().default('');
/** English is optional: without it the Bangla text is shown to everybody. */
const content=z.object({titleBn:z.string().trim().min(2).max(160),titleEn:optional(160),bodyBn:z.string().trim().min(2).max(3000),bodyEn:optional(3000)});
export const createPortalNoticeSchema=content.extend({classGroup:idSchema,shift:optional(100),send:z.enum(['','1']).optional().default(''),idempotencyKey:z.string().uuid()});
export const editPortalNoticeSchema=content.extend({id:idSchema});
