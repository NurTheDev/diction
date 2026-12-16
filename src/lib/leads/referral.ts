/**
 * #24 · Referrals. Who sent a visitor is stored as one key: a phone number in its 01XXXXXXXXX form,
 * or a centre student ID in upper case. Counts only: a reward that touches fees waits for the owner's
 * discount rules (#10), so nothing here changes money.
 */
import {normalizePhone} from '../center/phone';

export function normalizeReferrer(raw:unknown):string{
  const text=String(raw??'').trim();
  if(!text)return '';
  const phone=normalizePhone(text);
  if(phone)return phone;
  const id=text.toUpperCase().replace(/\s+/g,'');
  return /^[A-Z0-9][A-Z0-9/-]{1,39}$/.test(id)?id:'';
}

export type ReferralLead={referredBy?:string|null;status?:string;admission?:unknown;student?:unknown};
export type ReferralRow={referrer:string;referrals:number;converted:number};

/** The same "admitted" evidence the funnel counts: an admission, a student link, or the status. */
export const isConverted=(lead:ReferralLead)=>!!lead.admission||!!lead.student||lead.status==='admitted';

export function referralSummary(leads:ReferralLead[]):ReferralRow[]{
  const rows=new Map<string,ReferralRow>();
  for(const lead of leads){
    const key=String(lead.referredBy||'');
    if(!key)continue;
    const row=rows.get(key)||{referrer:key,referrals:0,converted:0};
    row.referrals++;
    if(isConverted(lead))row.converted++;
    rows.set(key,row);
  }
  return [...rows.values()].sort((a,b)=>b.converted-a.converted||b.referrals-a.referrals||a.referrer.localeCompare(b.referrer));
}
