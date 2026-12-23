import {z} from 'zod';
export const statuses=['pending','contacted','approved','enrolled','rejected'] as const;
export const idSchema=z.string().regex(/^[a-f\d]{24}$/i);
export const updateAdmissionSchema=z.object({id:idSchema,status:z.enum(statuses),notes:z.string().trim().max(3000)});
export const toggleSchema=z.object({id:idSchema,enabled:z.enum(['true','false'])});
