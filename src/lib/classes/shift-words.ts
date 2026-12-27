import {SAVED_SHIFT_WORDS} from './class-shared';

/**
 * The Bangla words behind the shift keys, in the order the day happens.
 *
 * A class stores the shifts it runs as canonical keys in `shifts[]`, and derives the one word a routine
 * reads from the first key. The routine stores that word, not the key, so anything offering the class's
 * other shifts has to translate the keys through the same list. These are the SAVED words: a screen
 * prints them through `shownShift()`.
 */
export async function classShiftWords():Promise<string[]>{
  return [...SAVED_SHIFT_WORDS];
}
