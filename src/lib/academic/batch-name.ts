/** Next free "Batch A", "Batch B"… of one class; `name` writes the title in each language. */
export function nextBatchTitles(taken:readonly {titleBn:string;titleEn:string}[],name:(letter:string)=>{titleBn:string;titleEn:string}){
  const used=new Set(taken.flatMap(batch=>[batch.titleBn,batch.titleEn]).map(title=>title.trim().toLowerCase()));
  for(const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'){
    const next=name(letter);
    if(!used.has(next.titleBn.toLowerCase())&&!used.has(next.titleEn.toLowerCase()))return next;
  }
  return {titleBn:'',titleEn:''};
}
