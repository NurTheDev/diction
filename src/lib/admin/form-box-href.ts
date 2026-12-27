/** What a link says to open a form. Everything else in the address is the list's own search. */
const FORM_KEYS=new Set(['new','edit','copy','enroll','lead','admission','name','saved','error']);

/** The list as it stands now, with or without a form open over it: filters and page number stay. */
export function listHref(path:string,query:Record<string,string|string[]|undefined>,form:Record<string,string>={}):string{
  const next=new URLSearchParams();
  for(const [key,value] of Object.entries(query)){
    const one=Array.isArray(value)?value[0]:value;
    if(one&&!FORM_KEYS.has(key))next.set(key,one);
  }
  for(const [key,value] of Object.entries(form))next.set(key,value);
  const text=next.toString();
  return text?`${path}?${text}`:path;
}
