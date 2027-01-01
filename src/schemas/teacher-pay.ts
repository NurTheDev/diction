import {z} from 'zod';
import {asciiDigits} from '@/lib/admin/format';
import {readTime} from '@/lib/routine/sheet-grid';
import {PAY_METHODS} from '@/models/TeacherPay';

const id=z.string().regex(/^[a-f\d]{24}$/i),day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value=>new Date(`${value}T00:00:00Z`).toISOString().slice(0,10)===value);
const text=(max:number)=>z.string().trim().max(max).default('');
const typed=(value:unknown)=>asciiDigits(String(value??'').trim());
const whole=(min:number,max:number)=>z.preprocess(typed,z.string().regex(/^\d{1,8}$/).transform(Number)).pipe(z.number().int().min(min).max(max));
/** Empty is "not decided", never zero. */
const maybeTaka=z.preprocess(value=>typed(value)||null,z.string().regex(/^\d{1,6}$/).transform(Number).nullable()).pipe(z.number().int().min(0).max(100000).nullable());
/** A time as people type it: 4:12, ৪:১২, 16:12 or 4:12 pm. 1 to 6 alone is the afternoon. */
const clock=z.preprocess(typed,z.string().max(20).transform((value,context)=>{
  if(!value)return '';
  const found=readTime(value);
  if(!found||found.end||found.rest.trim()){context.addIssue({code:'custom',message:'time'});return z.NEVER}
  return found.start;
}));
const flag=z.preprocess(value=>value==='on'||value==='1'||value===true,z.boolean());

export const classSchema=z.object({id:id.or(z.literal('')).default(''),teacher:id,day,
  /** The planned time the row stands for now; an extra class has none yet. */planned:z.string().regex(/^(?:|\d{2}:\d{2})$/).default(''),
  start:clock.refine(Boolean),end:clock,startedAt:clock,endedAt:clock,absent:flag,extra:flag,label:text(200),pay:maybeTaka,note:text(300)})
  .refine(row=>!row.end||row.end>row.start).refine(row=>!row.startedAt||!row.endedAt||row.endedAt>row.startedAt).refine(row=>!row.endedAt||!!row.startedAt);
export const rateSchema=z.object({teacher:id,perClass:whole(0,100000),longClass:maybeTaka,unpaid:flag});
export const paySchema=z.object({teacher:id,from:day,to:day,expected:whole(0,10000000),
  adjust:z.preprocess(value=>typed(value).replace(/^[−–]/,'-')||'0',z.string().regex(/^[+-]?\d{1,7}$/).transform(Number)),
  method:z.enum(PAY_METHODS),paidOn:day,note:text(300)}).refine(row=>row.from<=row.to).refine(row=>!row.adjust||!!row.note,{path:['note']});
export const reasonSchema=z.object({id,reason:z.string().trim().min(1).max(500)});
export const settingsSchema=z.object({lateMinutes:whole(0,240),shortMinutes:whole(0,240),longMinutes:whole(0,240),streak:whole(0,20),earlyMinutes:whole(0,240),
  checkWifi:flag,checkPlace:flag,metres:whole(20,2000),screenOn:flag});
export const spotSchema=z.object({lat:z.number().min(-90).max(90),lng:z.number().min(-180).max(180),accuracy:z.number().min(0).max(1e7).optional()});
/** A small drawing and nothing else: the picture is shown again on the printed sheet. */
export const signatureSchema=z.string().max(90000).regex(/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+=*$/);
