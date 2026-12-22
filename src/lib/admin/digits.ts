import {cookies} from 'next/headers';
import {getLocale} from 'next-intl/server';
import type {Digits} from './format';
/** Explicit preference wins. Without it, use the page language; failed locale reads default to Bangla. */
export function preferredDigits(saved:string|undefined,locale:string|undefined):Digits{
  if(saved==='en'||saved==='bn')return saved;
  return locale==='en'?'en':'bn';
}
/** Per-account browser preference; presentation only, not account or auth state. */
export async function dashboardDigits(userId:string):Promise<Digits>{
  const saved=(await cookies()).get(`diction_digits_${userId}`)?.value;
  if(saved==='en'||saved==='bn')return saved;
  try{return preferredDigits(saved,await getLocale())}catch{return 'bn'}
}
