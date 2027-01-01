'use client';
/**
 * R3.9 — the visitor side of Send SMS.
 *
 * One dialog does every send in this app (`SendSmsDialog`, R2); what this file adds is the three places a
 * lead can enter it, and the two things a lead entry point must never get wrong:
 *
 *  1. **Somebody who said "do not contact" is not texted, and the screen says so.** A blocked row offers no
 *     checkbox at all — it shows why instead — and the bar counts the blocked leads on this page out loud.
 *     That is a second layer, not the only one: `leadsForSms()` re-reads `canContact()` when the plan is
 *     built, so a visitor blocked in the minute since the page rendered is still not texted.
 *  2. **The send covers the people on screen, and nobody who left it.** Picking is per page. When the
 *     operator changes page or filter the list re-renders with other rows, and any picked id that is no
 *     longer on this screen drops out of the send rather than riding along invisibly — the button counts
 *     the ids it will actually hand over, so the number the operator reads is the number that goes.
 *
 * The picker holds the state; the bar and the row checkboxes read it through context, because the rows are
 * rendered by the server page and only the picker is a client boundary. A screen that does not wrap its
 * list in `LeadSmsPicker` renders no bar and no checkboxes at all — the context is absent, not empty.
 */
import {createContext,useCallback,useContext,useMemo,useState,type ReactNode} from 'react';
import {useTranslations} from 'next-intl';
import {MessageSquare} from 'lucide-react';
import SendSmsDialog from '@/components/admin/sms/send-sms-dialog';
import {leadSmsTally} from '@/lib/leads/lead-sms';
import type {LeadSmsKit} from '@/lib/leads/lead-sms';
import {formatNumber,type Digits} from '@/lib/admin/format';

/** One row of the list, as the picker needs it: an id, a name for the aria-label, and the two flags. */
export interface LeadSmsPick{id:string;studentName:string;contactable:boolean;hasPhone:boolean}

interface LeadSmsContextValue{
  /** Ids that are picked AND still on this screen — the only list a send may use. */
  picked:string[];
  toggle:(id:string,on:boolean)=>void;
  selectPage:(on:boolean)=>void;
  allPicked:boolean;
  openSend:()=>void;
  tally:{sendable:number;blocked:number;withoutPhone:number};
  kit:LeadSmsKit|null;
}

const LeadSmsContext=createContext<LeadSmsContextValue|null>(null);

/**
 * The one selection on this list, read by whoever needs it. The visitor bulk bar (owner review,
 * 2026-11-15) answers the same ticks the SMS picker owns, so a row is never picked twice in two places
 * that could disagree: the picker decides who may be ticked at all — a visitor who said "do not
 * contact" and one with no number get a reason instead of a checkbox — and the bar reads the result.
 * `null` means there is no picker here, so there is nothing to bulk-act on either.
 */
export function useLeadSmsContext():LeadSmsContextValue|null{return useContext(LeadSmsContext)}

export function LeadSmsPicker({rows,kit,digits='bn',language='bn',children}:{
  rows:LeadSmsPick[];kit:LeadSmsKit|null;digits?:Digits;language?:'bn'|'en';children:ReactNode;
}){
  const t=useTranslations('leads');
  const [picked,setPicked]=useState<string[]>([]);
  const [open,setOpen]=useState(false);
  /**
   * The ids the dialog was OPENED with, frozen (R3.11). Binding it to the live pick instead meant that
   * clearing the selection after a send — the whole point of the count on the button — also changed the
   * dialog's request, and a changed request resets the dialog: the operator who had just sent to twelve
   * visitors was looking at step 1 with no confirmation, and a list that re-rendered mid-dialog could
   * quietly change who the send covered. Permission is still re-read on the server at plan time, so
   * freezing the ids cannot text somebody who asked not to be.
   */
  const [dialogIds,setDialogIds]=useState<string[]>([]);
  // A row may only be picked if it can be contacted and has a number to be contacted on.
  const ids=useMemo(()=>rows.filter(row=>row.contactable&&row.hasPhone).map(row=>row.id),[rows]);
  const live=useMemo(()=>new Set(ids),[ids]);
  const sendIds=useMemo(()=>picked.filter(id=>live.has(id)),[picked,live]);
  const toggle=useCallback((id:string,on:boolean)=>{
    setPicked(current=>on?[...new Set([...current,id])]:current.filter(x=>x!==id));
  },[]);
  const selectPage=useCallback((on:boolean)=>setPicked(on?ids:[]),[ids]);
  const openSend=useCallback(()=>{setDialogIds(sendIds);setOpen(true)},[sendIds]);
  const allPicked=ids.length>0&&ids.every(id=>live.has(id)&&sendIds.includes(id));
  const tally=useMemo(()=>leadSmsTally(rows.map(row=>({contactable:row.contactable,hasPhone:row.hasPhone}))),[rows]);
  const value=useMemo<LeadSmsContextValue>(()=>({picked:sendIds,toggle,selectPage,allPicked,openSend,tally,kit}),
    [sendIds,toggle,selectPage,allPicked,openSend,tally,kit]);

  /**
   * No catalog, no picker. `kit` is null for a role that may not spend money on SMS at all — content
   * editors and exam managers, whom the send route answers with 403 — and rendering a checkbox that ends
   * in a refusal would be a button that lies. A staff kit is NOT null (R3.11): they get the picker, minus
   * the page-pick and minus the free text, so the two flags ride along in the kit and the bar reads them.
   * The list renders exactly as it did before this feature, with no bar and no column contents, because
   * without a provider the context is absent and `LeadSmsBar`/`LeadSmsCheck` return nothing at all.
   * Every hook above has already run, so the two returns cannot disagree about hook order.
   */
  if(!kit)return <>{children}</>;
  return <LeadSmsContext.Provider value={value}>
    {children}
    {open&&<SendSmsDialog
      open
      onClose={()=>setOpen(false)}
      request={{source:'leads',ids:dialogIds}}
      templates={kit.templates}
      institutePhone={kit.institutePhone}
      title={t('smsBulkTitle')}
      defaultTemplateKey="visitor_thanks"
      en={language==='en'}
      lockedText={kit.allowTextEdit===false}
      // Clearing the pick after a send is the point of the count on the button: the next send starts from
      // an empty selection rather than from the people who were just thanked.
      onSent={()=>setPicked([])}
    />}
  </LeadSmsContext.Provider>;
}

/** The bar above the list: pick the page, read what is excluded, open the dialog. */
export function LeadSmsBar({digits='bn'}:{digits?:Digits}){
  const t=useTranslations('leads');
  const sms=useContext(LeadSmsContext);
  if(!sms)return null;
  const excluded=[
    sms.tally.blocked>0?t('smsExcluded',{count:formatNumber(sms.tally.blocked,digits)}):'',
    sms.tally.withoutPhone>0?t('smsNoPhoneCount',{count:formatNumber(sms.tally.withoutPhone,digits)}):'',
  ].filter(Boolean).join(' · ');
  return <div className="lead-sms-bar" data-lead-sms-bar="">
    {/* R3.11: "everyone on this page" is the one tap a staff sender does not get — a selection they
        tick by hand is theirs to make, a one-tap send to everybody is not. */}
    {sms.kit?.allowPagePick!==false&&<label className="admin-check">
      <input type="checkbox" className="lead-sms-check" name="smsLeadPage" checked={sms.allPicked}
        onChange={event=>sms.selectPage(event.target.checked)} aria-label={t('smsSelectPage')}/>
      <span>{t('smsSelectPage')}</span>
    </label>}
    {sms.kit?.staffRestricted&&<span className="admin-help" data-sms-staff-hint="">{t('smsStaffHint')}</span>}
    {sms.picked.length>0&&<button type="button" className="admin-mini-button" data-sms-open="" onClick={sms.openSend}>
      <MessageSquare aria-hidden="true" size={14}/>
      {t('smsSelected',{count:formatNumber(sms.picked.length,digits)})}
    </button>}
    {excluded&&<span className="admin-help lead-sms-excluded" data-sms-excluded="">{excluded}</span>}
    <span className="admin-help">{t('smsHelp')}</span>
  </div>;
}

/**
 * One row's cell: a checkbox, or the reason there is not one. A blocked lead is never selectable here, so
 * the exclusion is visible in the list itself and not only in the dialog's skip report.
 */
/** The tick for one row. The column is as narrow as a tick, so a row that cannot be picked shows a dash with its reason. */
export function LeadSmsCheck({row}:{row:LeadSmsPick}){
  const t=useTranslations('leads');
  const sms=useContext(LeadSmsContext);
  if(!sms)return null;
  if(!row.contactable)return <span role="img" aria-label={t('smsBlockedRow')} title={t('smsBlockedRow')} data-sms-blocked="">—</span>;
  if(!row.hasPhone)return <span role="img" aria-label={t('noPhone')} title={t('noPhone')} data-sms-nophone="">—</span>;
  return <input type="checkbox" className="lead-sms-check" name="smsLead" value={row.id} data-sms-row=""
    aria-label={t('smsPickRow',{name:row.studentName})}
    checked={sms.picked.includes(row.id)} onChange={event=>sms.toggle(row.id,event.target.checked)}/>;
}
