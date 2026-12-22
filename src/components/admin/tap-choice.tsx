'use client';
/** One optional answer as tap buttons: tap to choose, tap again to clear. Nothing chosen posts an empty value. */
export function TapChoice({label,name,options,value,onChange}:{label:string;name:string;options:readonly (readonly [string,string])[];value:string;onChange:(value:string)=>void}){
  return <fieldset className="trial-length tap-choice" data-tap={name}><legend>{label}</legend>
    <input type="hidden" name={name} value={value}/>
    {options.map(([key,word])=><button key={key} type="button" className="admin-mini-button" aria-pressed={value===key}
      onClick={()=>onChange(value===key?'':key)}>{word}</button>)}
  </fieldset>;
}
