'use client';

import {useEffect,useId,useRef,useState} from 'react';
import {suggestCvQualifications} from '@/actions/teacher-cvs';

/** Reuse the centre's own saved spellings; never require a suggestion to be selected. */
export function CvQualificationInput({kind,label,defaultValue='',maxLength}:{
  kind:'university'|'department';label:string;defaultValue?:string;maxLength:number;
}){
  const id=useId();
  const field=useRef<HTMLInputElement>(null);
  const [query,setQuery]=useState('');
  const [options,setOptions]=useState<string[]>([]);
  useEffect(()=>{
    if(query.trim().length<2){setOptions([]);return}
    let active=true;
    const timer=setTimeout(()=>{
      void suggestCvQualifications(kind,query).then(values=>{if(active)setOptions(values)}).catch(()=>{if(active)setOptions([])});
    },200);
    return ()=>{active=false;clearTimeout(timer)};
  },[kind,query]);
  return <label>{label}
    <input ref={field} className="admin-input" name={kind} defaultValue={defaultValue} maxLength={maxLength}
      data-cv-university={kind==='university'?'':undefined}
      autoComplete="off" list={id} onFocus={()=>setQuery(field.current?.value||'')}
      onChange={event=>setQuery(event.target.value)}/>
    <datalist id={id}>{options.map(value=><option key={value} value={value}/>)}</datalist>
  </label>;
}
