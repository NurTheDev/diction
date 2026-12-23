/**
 * R3.13 · The three hand-offs a visitor row owes the spec: convert to admission, book a trial, and
 * mark not interested with a reason. Nothing here touches a collection — the module answers three
 * questions a screen or a test can ask on its own:
 *
 *   • what may a hand-off form show BEFORE the operator writes anything? Only what the lead already
 *     holds, and never its number: the phone is masked on the form and copied from the lead's own
 *     record on the server when the operator presses the button. A prefill that printed digits would
 *     put them into served HTML, which is exactly what R3.8 proved the Visitors screens do not do.
 *   • what stops a hand-off before it writes? A binned lead, a lead that was already handed over,
 *     and — for "not interested" — an empty
 *     reason, because a status that closes a promise without saying why is a row nobody can work.
 *   • which status does each hand-off land on? The vocabulary already carries all three
 *     (`admitted`, `trial_booked`, `not_interested`); this module names them in one place so a screen
 *     cannot drift into inventing a fourth.
 *
 * What this module deliberately does NOT do is guess: no date of birth, no gender, no guardian where
 * the lead has none, no subject a visitor never mentioned. Those stay empty on the form and are the
 * operator's to fill.
 *
 * And it imports nothing from `node:` — the standing rule for `src/lib/leads`, because client
 * components import these modules and a `node:` scheme in a browser bundle fails the production build.
 * The reference generator below uses Web Crypto for exactly that reason.
 */
import {CLASS_GRADES} from '@/lib/classes/class-catalog';
import {maskPhone} from './vocab';
import {renderLeadPair} from './lead-message';

/** The statuses the three hand-offs land on — the vocabulary's own words, not new ones. */
export const HANDOFF_STATUS={admission:'admitted',trial:'trial_booked',notInterested:'not_interested'} as const;

/** A reason long enough to mean something and short enough to read in the timeline. */
export const NOT_INTERESTED_REASON_MIN=3;
export const NOT_INTERESTED_REASON_MAX=200;

export interface HandoffLead{
  id:string;
  leadId:string;
  studentName:string;
  guardianName:string;
  school:string;
  /** 1–12 or null; the admission grades are strings over the same range. */
  classGroup:number|null;
  phones:{normalized:string;original:string}[];
  admission:string|null;
  trialBooking:string|null;
  trialProgram?:string|null;
  /** False once the trial was declined: an admission form may then be opened again. */
  trialOpen?:boolean;
}

export type HandoffRefusalCode='MISSING'|'BINNED'|'TRIAL_PROGRAM'|'ALREADY_CONVERTED'|'ALREADY_BOOKED'|'NO_PHONE'|'NO_REASON'|'REASON_TOO_SHORT'|'REASON_TOO_LONG'|'NO_CONSENT';
export interface HandoffRefusal{ok:false;code:HandoffRefusalCode;messageKey:string;messageParams:Record<string,string|number>;messageBn:string;messageEn:string}
const refusal=(code:HandoffRefusalCode,messageKey:string,messageParams:Record<string,string|number>={}):HandoffRefusal=>({ok:false,code,messageKey,messageParams,...renderLeadPair(messageKey,messageParams)});

/** The admission grade list is the intake schema's own: classes 1–12, nothing invented above or below. */
export const HANDOFF_GRADES=CLASS_GRADES;
export function handoffGrade(classGroup:number|null):string{return classGroup!==null&&HANDOFF_GRADES.includes(String(classGroup) as typeof HANDOFF_GRADES[number])?String(classGroup):''}

export interface AdmissionPrefill{
  studentName:string;guardianName:string;school:string;grade:string;
  /** Printed, never submitted: the number the server will copy from the lead. */
  phoneMask:string;hasPhone:boolean;
}
export function admissionPrefill(lead:HandoffLead):AdmissionPrefill{
  const first=lead.phones[0]?.normalized||'';
  return {
    studentName:lead.studentName,
    guardianName:lead.guardianName,
    school:lead.school,
    grade:handoffGrade(lead.classGroup),
    phoneMask:first?maskPhone(first):'',
    hasPhone:!!first,
  };
}

/** The reason behind "not interested": required, trimmed, and bounded. */
export function notInterestedReason(raw:unknown):{ok:true;reason:string}|HandoffRefusal{
  const reason=String(raw||'').trim().replace(/\s+/g,' ');
  if(!reason)return refusal('NO_REASON','errors.NO_REASON');
  if(reason.length<NOT_INTERESTED_REASON_MIN)return refusal('REASON_TOO_SHORT','errors.REASON_TOO_SHORT');
  if(reason.length>NOT_INTERESTED_REASON_MAX)return refusal('REASON_TOO_LONG','errors.REASON_TOO_LONG',{max:NOT_INTERESTED_REASON_MAX});
  return {ok:true,reason};
}

/**
 * The reference an admission gets: the intake screen's own shape (`ADM-2026-…`), so a
 * hand-off row and a public form row are indistinguishable in the list, in tracking and in export.
 */
export function handoffReference(prefix:'ADM',now:Date=new Date()):string{
  // Web crypto on purpose, not `node:crypto`: this module is imported by a client component for its
  // constants, and a `node:` scheme in a browser bundle fails the production build outright.
  const bytes=new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const hex=[...bytes].map(byte=>byte.toString(16).padStart(2,'0')).join('').toUpperCase();
  return `${prefix}-${now.getUTCFullYear()}-${hex}`;
}

/** What stops a hand-off, read off the lead alone — the checks a screen can show before any write. */
export function handoffBlock(lead:Pick<HandoffLead,'admission'|'trialBooking'|'phones'|'trialProgram'|'trialOpen'>,kind:'admission'|'trial'):HandoffRefusal|null{
  if(lead.trialProgram&&(kind==='trial'||lead.trialOpen!==false))return refusal('TRIAL_PROGRAM','errors.TRIAL_PROGRAM');
  if(kind==='admission'&&lead.admission)return refusal('ALREADY_CONVERTED','errors.ALREADY_CONVERTED');
  if(kind==='trial'&&lead.trialBooking)return refusal('ALREADY_BOOKED','errors.ALREADY_BOOKED');
  if(!lead.phones.length)return refusal('NO_PHONE','errors.NO_PHONE');
  return null;
}
