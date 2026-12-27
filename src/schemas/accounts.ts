import {z} from 'zod';
import {idSchema} from './admin';
import {optionalEmail,portalPhone} from './academic';
export const editPortalAccountSchema=z.object({id:idSchema,name:z.string().trim().min(2).max(120),email:optionalEmail,phone:portalPhone});
