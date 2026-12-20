import {z} from 'zod';
import {
  COURSE_BATCH_GRADES,
  COURSE_CUSTOM_SUBJECT_SENTINEL,
  isBuiltInCourseSubject,
  isCustomCourseSubjectKey,
} from '@/lib/content/course-catalog';
const required=z.string().trim().min(2).max(300),optional=z.string().trim().max(500);
const optionalSubject=z.string().trim().max(80).default('');
export const courseSchema=z.object({slug:z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80),grade:z.enum(COURSE_BATCH_GRADES),subject:z.string().trim().min(1).max(60),customSubjectBn:optionalSubject,customSubjectEn:optionalSubject,titleBn:required,titleEn:required,descriptionBn:required,descriptionEn:required,scheduleBn:optional,scheduleEn:optional,feeBn:optional,feeEn:optional,order:z.coerce.number().int().min(0).max(10000),published:z.boolean(),seats:z.coerce.number().int().min(0).max(1000).default(0),classGroup:z.union([z.literal(''),z.string().regex(/^[a-f\d]{24}$/i)]).default('')}).superRefine((v,ctx)=>{
  for(const [bn,en] of [[v.scheduleBn,v.scheduleEn],[v.feeBn,v.feeEn]])if(Boolean(bn)!==Boolean(en))ctx.addIssue({code:'custom',message:'Both language versions are required when supplied'});
  if(v.subject===COURSE_CUSTOM_SUBJECT_SENTINEL){
    if(v.customSubjectBn.length<2||v.customSubjectEn.length<2)ctx.addIssue({code:'custom',path:['customSubjectEn'],message:'Both Bangla and English names are required for a custom subject'});
  }else if(!isBuiltInCourseSubject(v.subject)&&!isCustomCourseSubjectKey(v.subject)){
    ctx.addIssue({code:'custom',path:['subject'],message:'Invalid subject'});
  }
});
