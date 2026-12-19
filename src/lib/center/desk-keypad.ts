/** Cash desk keypad only edits numeric drafts. Payments are still saved through the normal validated form. */
export function keypadValue(current:string,key:string):string{
  const digits=current.replace(/[\u09e6-\u09ef]/g,c=>String(c.charCodeAt(0)-0x09e6)).replace(/[^0-9]/g,'');
  if(key==='clear')return '';
  if(key==='back')return digits.slice(0,-1);
  if(!/^[0-9]$/.test(key))return digits;
  return (digits+key).slice(0,12);
}
