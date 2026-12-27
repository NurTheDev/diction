/** Optional shortcuts: keep arbitrary staff text as-is, never replace it with a parsed shift. */
export const FREE_TIME_CHOICES=['Full Time','Flexible','After 3:00 PM','Morning','Day','Evening','Night','Weekdays','Weekends'] as const;
export function toggleFreeTime(text:string,choice:string):string{
  const words=text.split(',').map(s=>s.trim()).filter(Boolean);
  const index=words.findIndex(word=>word.toLocaleLowerCase()===choice.toLocaleLowerCase());
  if(index>=0)words.splice(index,1);
  else words.push(choice);
  return words.join(', ');
}
export function hasFreeTime(text:string,choice:string):boolean{
  return text.split(',').some(word=>word.trim().toLocaleLowerCase()===choice.toLocaleLowerCase());
}
