'use client';
/**
 * The corner message's own bus: how a control raises a toast, and how the shell hears it.
 *
 * This lives apart from the host that paints the toast on purpose, and the reason is a wall rather than
 * a tidiness habit. The marks grid is rendered on two screens: the owner's exam page inside the admin
 * shell, and a teacher's own exam page in the portal — which ships the `exams` catalog alone, so that a
 * teacher's screen carries no admin copy, not even in the bytes behind the visible ones. A grid that
 * imported the host would drag the host's own vocabulary (`adminWork`) onto that teacher's page, and the
 * provider-chain rule in `tests/i18n-catalog.test.ts` would fail the page for a group it never paints.
 *
 * So raising a toast is a plain DOM event with no words in it, and painting one — with the catalog the
 * shell already carries — stays in `recycle-toast-host.tsx`. A screen with no host simply hears nothing:
 * the grid's own status line says the same sentence, which is why the teacher's page needs no host.
 */
import type {ActionState} from '@/actions/admin';

export type FeedbackAction={label:string;run:()=>void};

export interface RecycleToast{
  id:number;
  state:ActionState;
  success:string;
  error:string;
  conflict?:string;
  actions?:FeedbackAction[];
}

export const RECYCLE_TOAST_EVENT='recycle:toast';

let sequence=0;
// A server action can revalidate the admin layout while its client-side answer is
// arriving. Keep the most recent answer briefly so a remounted host can pick it up;
// the DOM event alone is lost if no host is subscribed at that instant.
let latest:{toast:RecycleToast;expiresAt:number}|null=null;
const retentionMs=15000;

export function currentRecycleToast():RecycleToast|null{
  if(latest&&latest.expiresAt>Date.now())return latest.toast;
  latest=null;
  return null;
}

/** React reads the snapshot again after subscribing, closing the render/subscribe gap. */
export function subscribeRecycleToast(listener:()=>void):()=>void{
  document.addEventListener(RECYCLE_TOAST_EVENT,listener);
  return ()=>document.removeEventListener(RECYCLE_TOAST_EVENT,listener);
}

/** Dismissing an old toast must never erase a newer answer. */
export function dismissRecycleToast(id:number):void{
  if(latest?.toast.id!==id)return;
  latest=null;
  if(typeof document!=='undefined')document.dispatchEvent(new Event(RECYCLE_TOAST_EVENT));
}

/** Raise a toast. Safe from a server render (where there is no document) and from a page with no host. */
export function showRecycleToast(toast:Omit<RecycleToast,'id'>):void{
  if(typeof document==='undefined')return;
  sequence+=1;
  const answer={...toast,id:sequence};
  latest={toast:answer,expiresAt:Date.now()+retentionMs};
  document.dispatchEvent(new CustomEvent<RecycleToast>(RECYCLE_TOAST_EVENT,{detail:answer}));
}
