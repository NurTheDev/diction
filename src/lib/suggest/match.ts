export type SuggestItem={name:string;aliases?:readonly string[]};

/** "Mirpur Girls' Ideal & College" -> "mirpur girls ideal and college" (Bangla letters are kept). */
export const foldName=(raw:string):string=>raw.toLowerCase().replace(/&/g,' and ').replace(/['’`.]/g,'')
  .replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim();
const SKIP=new Set(['and','of','the','for']);
/** "University of Dhaka" -> "ud": first letters, so typed initials work without a hand-written alias. */
const initials=(folded:string):string=>folded.split(' ').filter(word=>word&&!SKIP.has(word)).map(word=>[...word][0]).join('');

/** Lower is better, -1 is no match. The query must be folded already. */
function score(query:string,item:SuggestItem):number{
  const name=foldName(item.name),aliases=(item.aliases||[]).map(foldName);
  if(aliases.includes(query))return 0;
  if(name.startsWith(query))return 1;
  if(aliases.some(alias=>alias.startsWith(query)))return 2;
  if(query.length>1&&initials(name).startsWith(query.replace(/ /g,'')))return 3;
  const words=[name,...aliases].join(' ').split(' ');
  if(query.split(' ').every(part=>words.some(word=>word.startsWith(part))))return 4;
  return query.length>2&&name.includes(query)?5:-1;
}

/** Best matches first; equal matches keep list order, so put the most used names first in the list. */
export function rankSuggestions(raw:string,items:readonly SuggestItem[],limit=8):string[]{
  const query=foldName(raw);
  if(!query)return items.slice(0,limit).map(item=>item.name);
  return items.map((item,index)=>({name:item.name,index,rank:score(query,item)})).filter(row=>row.rank>=0)
    .sort((a,b)=>a.rank-b.rank||a.index-b.index).slice(0,limit).map(row=>row.name);
}

/** Built-in names first, then saved names that are not the same name written another way. */
export function mergeSuggestions(builtIn:readonly SuggestItem[],saved:readonly string[]):SuggestItem[]{
  const seen=new Set(builtIn.flatMap(item=>[item.name,...(item.aliases||[])].map(foldName)));
  const out=[...builtIn];
  for(const name of saved){const key=foldName(name);if(key&&!seen.has(key)){seen.add(key);out.push({name:name.trim()})}}
  return out;
}
