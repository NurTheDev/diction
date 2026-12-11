"use client";
import {useRouter} from 'next/navigation';
import {useState} from 'react';

/** Re-run the existing server reads; no new endpoint or cached dashboard copy. */
export function CardRetry({label}:{label:string}){
  const router=useRouter();const [busy,setBusy]=useState(false);
  return <button type="button" disabled={busy} className="admin-mini-button" onClick={()=>{
    setBusy(true);router.refresh();window.setTimeout(()=>setBusy(false),8500);
  }}>{label}</button>;
}
