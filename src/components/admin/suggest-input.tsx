'use client';
import {useEffect,useId,useMemo,useRef,useState,type ComponentPropsWithRef,type KeyboardEvent} from 'react';
import {mergeSuggestions,rankSuggestions,type SuggestItem} from '@/lib/suggest/match';

type Props=Omit<ComponentPropsWithRef<'input'>,'list'|'role'>&{
  items:readonly SuggestItem[];
  /** Names already saved in the app. Called once, on first focus. Leave out on public pages. */
  loadSaved?:()=>Promise<string[]>;
};

/** A normal text input with instant suggestions. Free text is always allowed. */
export function SuggestInput({items,loadSaved,onInput,onFocus,onBlur,onKeyDown,ref,...input}:Props){
  const id=useId(),field=useRef<HTMLInputElement>(null),asked=useRef(false);
  const [saved,setSaved]=useState<string[]>([]),[query,setQuery]=useState(''),[open,setOpen]=useState(false),[active,setActive]=useState(-1);
  const all=useMemo(()=>mergeSuggestions(items,saved),[items,saved]);
  const options=useMemo(()=>open?rankSuggestions(query,all).filter(name=>name!==query):[],[open,query,all]);
  const shown=open&&options.length>0;
  useEffect(()=>{if(active>=0)document.getElementById(`${id}-${active}`)?.scrollIntoView({block:'nearest'})},[active,id]);

  /* Write through the browser's own setter and fire a real input event: this works for forms that use
     defaultValue, forms that use value + onChange, and form.reset(). */
  const choose=(name:string):void=>{
    const el=field.current;if(!el)return;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(el,name);
    el.dispatchEvent(new Event('input',{bubbles:true}));
    setOpen(false);setActive(-1);el.focus();
  };
  const keys=(event:KeyboardEvent<HTMLInputElement>):void=>{
    onKeyDown?.(event);
    if(event.nativeEvent.isComposing)return;
    if(event.key==='ArrowDown'||event.key==='ArrowUp'){
      event.preventDefault();
      if(!shown){setQuery(event.currentTarget.value);setOpen(true);return}
      setActive(at=>(at+(event.key==='ArrowDown'?1:-1)+options.length+(at<0&&event.key==='ArrowUp'?1:0))%options.length);
    }else if(event.key==='Enter'&&shown&&active>=0){event.preventDefault();choose(options[active])}
    else if(event.key==='Escape'&&shown){event.preventDefault();event.stopPropagation();setOpen(false);setActive(-1)}
  };
  return <span className="suggest">
    <input {...input} ref={el=>{field.current=el;if(typeof ref==='function')ref(el);else if(ref)(ref as {current:HTMLInputElement|null}).current=el}} role="combobox" autoComplete="off" aria-autocomplete="list" aria-expanded={shown}
      aria-controls={shown?`${id}-list`:undefined} aria-activedescendant={shown&&active>=0?`${id}-${active}`:undefined}
      onKeyDown={keys}
      onInput={event=>{onInput?.(event);setQuery(event.currentTarget.value);setOpen(true);setActive(-1)}}
      onFocus={event=>{onFocus?.(event);setQuery(event.currentTarget.value);
        if(loadSaved&&!asked.current){asked.current=true;loadSaved().then(setSaved).catch(()=>{asked.current=false})}}}
      onBlur={event=>{onBlur?.(event);setOpen(false);setActive(-1)}}/>
    {shown&&<span className="suggest-list" role="listbox" id={`${id}-list`}>
      {options.map((name,index)=><span key={name} id={`${id}-${index}`} role="option" aria-selected={index===active}
        className="suggest-option" onPointerDown={event=>event.preventDefault()} onClick={event=>{event.preventDefault();choose(name)}}>{name}</span>)}
    </span>}
  </span>;
}
