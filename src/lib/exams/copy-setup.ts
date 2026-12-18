type Name={bn:string;en?:string};
export type ExamSetupSource={name:Name;type:string;date:string;classGroups:unknown[];subjects:{name:Name;fullMarks:number;passMarks:number;parts?:{name:Name;marks:number}[]}[];gradeBands:{min:number;label:string;point?:number}[]};
/** Only the shape. A fresh request id, date and generated title come from the create form;
 * marks, positions, participants and publication status never enter this data. */
export function copiedExamSetup(source:ExamSetupSource,availableClassIds:readonly string[],today:string,locale:string){
 const label=(name:Name)=>(locale==='en'&&name.en)||name.bn;
 const allowed=new Set(availableClassIds);
 return {id:'',name:'',type:source.type,date:today,scaleName:'',
  classIds:source.classGroups.map(String).filter(id=>allowed.has(id)),
  subjects:source.subjects.map(subject=>({name:label(subject.name),full:subject.fullMarks,pass:subject.passMarks,
   parts:(subject.parts||[]).map(part=>({name:label(part.name),marks:part.marks}))})),
  bands:source.gradeBands.map(band=>({min:band.min,label:band.label,point:band.point??0}))};
}
