import 'server-only';
/**
 * #25 · A public practice test becomes a visitor record. The score is worked out again on the server
 * from the stored answer key (the browser's number is never trusted). A new number becomes one visitor
 * with source `other` and a note naming the test and score; a number already on file gets that note
 * on the existing visitor instead of a second record.
 */
import {addLeadNote,createQuickLead} from './leads';

/** The public website is the author of these notes, not a staff member: a fixed, never-assigned id. */
export const WEBSITE_ACTOR='000000000000000000000000';

export function scoreAnswers(correct:number[],answers:number[]){
  return correct.reduce((sum,key,i)=>sum+(answers[i]===key?1:0),0);
}

export async function practiceLead(input:{name:string;phone:string;title:string;grade:string;correct:number[];answers:number[]},note:(score:number,total:number)=>string){
  const score=scoreAnswers(input.correct,input.answers);
  const text=note(score,input.correct.length).slice(0,1000);
  const made=await createQuickLead({studentName:input.name,phone:input.phone,classLabel:input.grade,source:'other',note:text},WEBSITE_ACTOR);
  if(made.ok)return {status:'new' as const,score};
  if('holders' in made&&made.holders.length){
    const added=await addLeadNote(made.holders[0].id,text,'interested',WEBSITE_ACTOR);
    if(added.ok)return {status:'again' as const,score};
  }
  return {status:'error' as const,code:'code' in made?made.code:'',score};
}
