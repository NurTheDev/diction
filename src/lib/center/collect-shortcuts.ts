/** Dues-list arrow navigation: nothing selected → first/last; clamp at either end. */
export function nextDueIndex(current:number,length:number,direction:-1|1):number{
  if(length<=0)return -1;
  if(current<0)return direction===1?0:length-1;
  return Math.min(length-1,Math.max(0,current+direction));
}

/** Do not steal typing or navigation from other inputs and editable widgets. */
export function typingTarget(target:EventTarget|null):boolean{
  if(typeof Element==='undefined'||!(target instanceof Element))return false;
  return !!target.closest('input,textarea,select,[contenteditable="true"],[role="textbox"]');
}
