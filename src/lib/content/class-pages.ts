/** #27 · Class landing pages: `/courses/class-8`. A page exists only while a published course has that grade. */
import {CLASS_GRADES} from '@/lib/classes/class-catalog';
export const COURSE_GRADES=CLASS_GRADES;

export function gradeFromParam(param:string):string|null{
  const m=/^class-(\d{1,2})$/.exec(param);
  return m&&(COURSE_GRADES as readonly string[]).includes(m[1])?m[1]:null;
}

export const gradeParam=(grade:string)=>`class-${grade}`;

/** Course JSON-LD for one class page: an ItemList of the centre's courses for that grade. */
export function classPageJsonLd({origin,locale,grade,name,courses}:{origin:string;locale:string;grade:string;name:string;courses:{title:string;description:string}[]}){
  const url=`${origin.replace(/\/$/,'')}/${locale}/courses/${gradeParam(grade)}`;
  return {
    '@context':'https://schema.org','@type':'ItemList',url,name,
    itemListElement:courses.map((c,i)=>({'@type':'ListItem',position:i+1,item:{
      '@type':'Course',name:c.title,description:c.description,educationalLevel:`Class ${grade}`,
      provider:{'@type':'EducationalOrganization',name:'Diction Coaching Center',url:origin.replace(/\/$/,'')},
    }})),
  };
}
