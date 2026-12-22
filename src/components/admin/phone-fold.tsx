"use client";
import {useEffect,useState,type ReactNode} from 'react';

/**
 * A home-screen section that is folded to one line on a phone and simply there on a wider screen, where
 * the line itself is not painted. Until the width is known the phone stylesheet keeps the body hidden, so
 * a phone never flashes the long page first.
 */
export function PhoneFold({title,body='',children}:{title:string;/** The layout class of what is inside. */body?:string;children:ReactNode}){
  const [open,setOpen]=useState<boolean|null>(null);
  useEffect(()=>{
    const phone=window.matchMedia('(max-width: 760px)');
    const follow=()=>setOpen(!phone.matches);
    follow();
    phone.addEventListener('change',follow);
    return ()=>phone.removeEventListener('change',follow);
  },[]);
  return <details className="phone-fold" data-phone-fold="" data-ready={open===null?undefined:''} open={open!==false}
    onToggle={event=>{const now=event.currentTarget.open;setOpen(was=>was===null?was:now)}}>
    <summary>{title}</summary>
    <div className={`phone-fold-body ${body}`}>{children}</div>
  </details>;
}
