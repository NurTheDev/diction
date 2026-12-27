import {z} from 'zod';
import {idSchema} from './admin';
const optional=(max:number)=>z.string().trim().max(max).optional().default('');
export const MAX_MATERIAL_BYTES=2*1024*1024;
/** English is optional: without it the Bangla text is shown to everybody. */
export const materialMetadataSchema=z.object({classGroup:idSchema,shift:optional(100),titleBn:z.string().trim().min(2).max(160),titleEn:optional(160),descriptionBn:optional(500),descriptionEn:optional(500)});
export function isPdf(bytes:Uint8Array){return bytes.length>=5&&bytes[0]===0x25&&bytes[1]===0x50&&bytes[2]===0x44&&bytes[3]===0x46&&bytes[4]===0x2d}
