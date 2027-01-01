'use client';
import {useEffect,useRef,useState} from 'react';
import {useTranslations} from 'next-intl';

/** A box to sign in with a finger, a pen or the mouse. `onDone` gets the drawing; without it the form around it gets a field. */
export function SignPad({name,onDone,busy=false}:{name?:string;onDone?:(drawing:string)=>void;busy?:boolean}){
  const t=useTranslations('teacherPay.sign'),canvas=useRef<HTMLCanvasElement>(null),pen=useRef(false),[drawing,setDrawing]=useState('');
  useEffect(()=>{
    const context=canvas.current?.getContext('2d');
    if(context)Object.assign(context,{lineWidth:3,lineCap:'round',lineJoin:'round',strokeStyle:'#14163c'});
  },[]);
  const spot=(event:React.PointerEvent<HTMLCanvasElement>)=>{const box=event.currentTarget.getBoundingClientRect();
    return [(event.clientX-box.left)*event.currentTarget.width/box.width,(event.clientY-box.top)*event.currentTarget.height/box.height] as const};
  const lift=()=>{if(pen.current){pen.current=false;setDrawing(canvas.current?.toDataURL('image/png')||'')}};
  return <div className="tp-sign">
    <canvas ref={canvas} width={480} height={160} aria-label={t('box')} role="img" data-sign-pad
      onPointerDown={event=>{event.currentTarget.setPointerCapture(event.pointerId);pen.current=true;const context=event.currentTarget.getContext('2d'),[x,y]=spot(event);context?.beginPath();context?.moveTo(x,y);context?.lineTo(x+.1,y);context?.stroke()}}
      onPointerMove={event=>{if(!pen.current)return;const context=event.currentTarget.getContext('2d'),[x,y]=spot(event);context?.lineTo(x,y);context?.stroke()}}
      onPointerUp={lift} onPointerCancel={lift}/>
    {name&&<input type="hidden" name={name} value={drawing}/>}
    <div className="tp-buttons">
      <button type={onDone?'button':'submit'} className="button button-navy" disabled={!drawing||busy} onClick={onDone&&(()=>onDone(drawing))} data-sign-save>{t('save')}</button>
      <button type="button" className="admin-mini-button" disabled={!drawing||busy} onClick={()=>{const node=canvas.current;node?.getContext('2d')?.clearRect(0,0,node.width,node.height);setDrawing('')}}>{t('clear')}</button>
    </div>
  </div>;
}
