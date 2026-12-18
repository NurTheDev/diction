export type PaperDensity='four'|'two'|'one';
/** Avoid four tiny, unreadable copies when a monthly syllabus is long. The thresholds
 * budget for both row count and wraps inside a narrow A4 column. */
export function routinePaperDensity(entries:ReadonlyArray<{subject:string;syllabus:string}>):PaperDensity{
  const total=entries.reduce((sum,row)=>sum+row.subject.length+row.syllabus.length,0);
  const longest=entries.reduce((max,row)=>Math.max(max,row.syllabus.length),0);
  if(entries.length>0&&entries.length<=12&&total<=550&&longest<=75)return 'four';
  if(entries.length>0&&entries.length<=20&&total<=1150&&longest<=150)return 'two';
  return 'one';
}
