'use client';
import {useCallback,useEffect,useId,useRef,useTransition,type ReactNode} from 'react';
import {useTranslations} from 'next-intl';
import {X} from 'lucide-react';
import {usePathname,useRouter} from '@/i18n/navigation';
import {FormBoxContext} from './form-box-context';
import {showRecycleToast} from './toast-bus';

/**
 * The one box every add and edit form opens in, over the list it belongs to (docs/LIST-PATTERN.md).
 *
 * A page renders it for `?new=1` or `?edit=…` with `closeHref`, so every link in the app that points at a
 * form opens the box and Back closes it. A component that keeps its own open state passes `onClose`.
 * Leaving with something typed asks first, through the same guard as every other way of leaving.
 */
export function FormBox({title,help,actions,size='md',closeOnSave=true,closeHref,onClose,children}:{
  title:string;help?:ReactNode;actions?:ReactNode;size?:'sm'|'md'|'lg';
  /** Off when the answer itself must be read, such as a new student's one-time password. */
  closeOnSave?:boolean;closeHref?:string;onClose?:()=>void;children:ReactNode;
}){
  const t=useTranslations('formBox'),router=useRouter(),path=usePathname(),titleId=useId();
  const dialog=useRef<HTMLDialogElement>(null),gone=useRef(false);
  const [leaving,startLeaving]=useTransition();
  const leave=useCallback(()=>{
    if(closeHref){startLeaving(()=>router.replace(closeHref,{scroll:false}));return}
    onClose?.();
    // Opened by a link: without this the address still says "open", and the same link would do nothing the next time.
    const query=new URLSearchParams(window.location.search);
    if(!query.has('new'))return;
    query.delete('new');router.replace(`${path}${query.size?`?${query}`:''}`,{scroll:false});
  },[closeHref,onClose,path,router]);
  const ask=()=>{
    if(window.dispatchEvent(new CustomEvent('admin:request-navigation',{cancelable:true,detail:{proceed:leave}})))leave();
  };
  const saved=useCallback((message:string)=>{
    showRecycleToast({state:{status:'ok'},success:message,error:''});
    leave();
  },[leave]);
  useEffect(()=>{
    const node=dialog.current;
    gone.current=false;
    if(node&&!node.open)node.showModal();
    // A phone would cover half the form with its keyboard, so only a desk starts in the first field.
    if(window.matchMedia('(pointer: fine)').matches)
      node?.querySelector<HTMLElement>('.form-box-body :is(input:not([type="hidden"]), select, textarea):not(:disabled)')?.focus();
    return ()=>{gone.current=true;node?.close()};
  },[]);
  // The list behind it comes from the server, which can take seconds: the box goes at once. Still here when that
  // is over (the same form was asked for again, or the list never came), it opens again.
  useEffect(()=>{
    const node=dialog.current;
    if(!node)return;
    gone.current=leaving;
    if(leaving)node.close();
    else if(!node.open)node.showModal();
  },[leaving]);
  return <FormBoxContext value={closeOnSave?saved:null}>
    <dialog ref={dialog} className={`form-box form-box-${size}`} aria-labelledby={titleId} data-form-box
      onCancel={event=>{if(event.target===event.currentTarget){event.preventDefault();ask()}}}
      onClose={event=>{
        // A second Escape closes a dialog without asking. Put it back, then ask.
        const node=event.currentTarget;
        if(event.target!==node||gone.current||node.open)return;
        node.showModal();ask();
      }}
      onMouseDown={event=>{if(event.target===event.currentTarget)ask()}}>
      <div className="form-box-frame">
        <header className="form-box-head">
          <div><h2 id={titleId}>{title}</h2>{help&&<p>{help}</p>}</div>
          {actions&&<div className="form-box-actions">{actions}</div>}
          <button type="button" className="form-box-close" onClick={ask} aria-label={t('close')} data-form-box-close><X size={20} aria-hidden="true"/></button>
        </header>
        <div className="form-box-body">{children}</div>
      </div>
    </dialog>
  </FormBoxContext>;
}
