import {asciiDigits} from '@/lib/admin/format';

type Candidate={id:string;level?:string;name:{bn:string;en?:string}};
/** A suggestion, NEVER a selection: match the public grade to an explicit class level
 * or a whole class name. No fuzzy substring match (Class 9 must not suggest Class 19).
 * The translated levels are existing class-editor choices, not invented labels. */
export function admissionClassSuggestions(grade:string,classes:readonly Candidate[],levels:{bn:readonly string[];en:readonly string[]}):string[]{
 if(!/^(?:[4-9]|1[0-2])$/.test(grade))return [];
 const n=Number(grade),index=n-5;
 const words=['four','five','six','seven','eight','nine','ten','eleven','twelve'];
 const numeric=new RegExp(`^(?:(?:class|grade)\\s*)?${grade}(?:\\s*(?:class|grade))?$`,'i');
 const textual=new RegExp(`^(?:class\\s+)?${words[n-4]}(?:\\s+class)?$`,'i');
 const localized=index>=0&&index<levels.bn.length?[levels.bn[index],levels.en[index]]:[];
 const match=(value:string)=>{
  const cleaned=asciiDigits(value).trim().replace(/\s+/g,' ');
  return numeric.test(cleaned)||textual.test(cleaned)||localized.some(level=>asciiDigits(level).trim().toLocaleLowerCase()===cleaned.toLocaleLowerCase());
 };
 return classes.filter(c=>match(c.level||'')||match(c.name.bn)||match(c.name.en||'')).map(c=>c.id);
}
