'use client';

import {savedNames} from '@/actions/suggest';

type Kind='school'|'department'|'university'|'institute';
/** Reuse the one request throughout this page visit; a failed request may be retried on next focus. */
const names=new Map<Kind,Promise<string[]>>();
export function loadSavedNames(kind:Kind):Promise<string[]>{
  let pending=names.get(kind);
  if(!pending){
    pending=savedNames(kind).catch(error=>{names.delete(kind);throw error});
    names.set(kind,pending);
  }
  return pending;
}
