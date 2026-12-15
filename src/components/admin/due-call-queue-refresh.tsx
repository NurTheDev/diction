'use client';
import {useEffect} from 'react';
import {useRouter} from 'next/navigation';

/** Exactly one background refresh per displayed queue, regardless of card count.
 * On return to the tab, refresh once immediately to pick up another caller's claim. */
export function DueCallQueueRefresh(){
  const router=useRouter();
  useEffect(()=>{
    let lastRefresh=Date.now(),lastReturn=0,wasAway=false;
    function refresh(force=false){
      if(document.visibilityState!=='visible')return;
      const now=Date.now();
      if(force?now-lastReturn<1000:now-lastRefresh<30000)return;
      lastRefresh=now;
      if(force)lastReturn=now;
      router.refresh();
    }
    function onReturn(){
      if(!wasAway||document.visibilityState!=='visible')return;
      wasAway=false;
      refresh(true);
    }
    function onVisibility(){
      if(document.visibilityState==='hidden')wasAway=true;
      else onReturn();
    }
    function onBlur(){wasAway=true}
    const timer=window.setInterval(()=>refresh(),30000);
    document.addEventListener('visibilitychange',onVisibility);
    window.addEventListener('blur',onBlur);
    window.addEventListener('focus',onReturn);
    return ()=>{
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange',onVisibility);
      window.removeEventListener('blur',onBlur);
      window.removeEventListener('focus',onReturn);
    };
  },[router]);
  return null;
}
