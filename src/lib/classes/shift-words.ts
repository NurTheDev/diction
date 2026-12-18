import bn from '@/messages/bn.json';
import {CLASS_SHIFT_KEYS} from './class-shared';

/**
 * The Bangla words behind the three shift keys, in the order the day happens.
 *
 * A class stores the shifts it runs as canonical keys in `shifts[]`, and derives the one word a routine
 * reads from the first key. The routine stores that word, not the key, so anything offering the class's
 * other shifts has to translate the keys through the same catalog — one mapping, used by the class write
 * and by the routine read, so the two cannot drift apart.
 */
export async function classShiftWords():Promise<string[]>{
  // The canonical shift labels must also be readable from background jobs and database tests,
  // where next-intl has no request/config context. Keep the words in the same Bangla catalog.
  return CLASS_SHIFT_KEYS.map(key=>String(
    bn.classAdmin[key==='morning'?'shiftMorning':key==='day'?'shiftDay':'shiftEvening']||''
  ));
}
