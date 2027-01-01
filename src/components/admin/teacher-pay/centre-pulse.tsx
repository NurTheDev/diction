'use client';
import {useEffect} from 'react';

/** On the centre's own computer: tells the website the address of the centre's internet, now, every five minutes, and when the line comes back. */
export function CentrePulse(){
  useEffect(()=>{
    const say=()=>{void fetch('/api/centre-network',{method:'POST',keepalive:true}).catch(()=>{/* No line now; `online` says it again. */})};
    say();
    const timer=window.setInterval(say,300000);
    window.addEventListener('online',say);
    return ()=>{window.clearInterval(timer);window.removeEventListener('online',say)};
  },[]);
  return null;
}
