/**
 * O1 · Class and batch management — the words and shapes, with no database behind them.
 *
 * This module exists because of one rule that is easy to break and impossible to see on a screen that
 * works: **a client component may only import modules that hold nothing but words, shapes and
 * arithmetic.** The class board's read lives in `class-view.ts`, which opens a Mongoose connection and
 * registers models. A client component that imports one helper from it drags that whole module into the
 * browser bundle, and there the model registration has nothing to register against — so the screen
 * renders on the server, arrives in the browser, and dies at hydration with a sentence about a model
 * that does not exist. The operator sees "the data could not be read" on a screen whose data was read
 * perfectly well, and the only trace is a client-side error nobody is looking at.
 *
 * So the three things the screen and its server action both need — the shift keys a checkbox writes,
 * the test for one, and the rule that says which words a card shows — live here, where they cost
 * nothing, and `class-view.ts` hands them on for the server's convenience. Nothing in this file may
 * import a model, Mongoose, or a server action.
 */
/** The shift keys this screen's own checkboxes write. A word already on the class is left as it is. */
export const CLASS_SHIFT_KEYS=['morning','day','evening','night'] as const;
export type ClassShiftKey=typeof CLASS_SHIFT_KEYS[number];
// i18n-scan-allow-start - the words routines and classes are SAVED with, one behind each key. Never change them.
export const SAVED_SHIFT_WORDS:readonly string[]=['সকাল','দুপুর','সন্ধ্যা','রাত'];
/** The third shift is called the afternoon now (owner, 2026-12-27); everything saved before keeps its old word underneath. */
const AFTERNOON='বিকাল';
// i18n-scan-allow-end
/** What a class without a shift is saved under, in its exams and its routine. It has no word of its own on screen. */
export const WHOLE_CLASS='general';
export const shownShift=(word:string):string=>word===WHOLE_CLASS?'':word===SAVED_SHIFT_WORDS[2]?AFTERNOON:word;
/** The word a typed shift is saved under. */
export const savedShift=(word:string):string=>word===AFTERNOON?SAVED_SHIFT_WORDS[2]:word;
export type ShiftLabels=Record<ClassShiftKey,string>;
/** The four words in the reader's language, from the `classAdmin` texts. */
export const shiftLabelsOf=(t:(key:'shiftMorning'|'shiftDay'|'shiftEvening'|'shiftNight')=>string):ShiftLabels=>
  ({morning:t('shiftMorning'),day:t('shiftDay'),evening:t('shiftEvening'),night:t('shiftNight')});

/** A saved routine shift in the reader's own language; '' for a class without shifts. */
export function shiftIn(word:string,labels:ShiftLabels):string{
  const at=SAVED_SHIFT_WORDS.indexOf(word);
  return at>=0?labels[CLASS_SHIFT_KEYS[at]]:shownShift(word);
}

/** The ONE shift an exam is for, or '' when it is for the whole class: 'general' is written for a class without shifts. */
export const oneShift=(shift:string|null|undefined):string=>shift&&shift!==WHOLE_CLASS?shift:'';

/** The shift a student takes along into another class: their own, when that class runs it. */
export const shiftInClass=(own:string|undefined,group:{shifts?:string[]}):string=>own&&group.shifts?.includes(own)?own:'';

/** True when a stored shift is one of the four keys, so the card may translate it. */
export function isShiftKey(value:string):value is ClassShiftKey{
  return (CLASS_SHIFT_KEYS as readonly string[]).includes(String(value||'').trim().toLowerCase());
}

/**
 * What a class's card says its shifts are.
 *
 * A class written before this screen holds one free word in `shift` — the owner's own, sometimes in
 * Bangla — and that word is shown exactly as it stands. A class written here holds keys, and each key
 * is shown through the catalog in the language being read. Both arrive in one list, so a card never
 * says "no shift" about a class that has one.
 */
export function shiftWordsOf(card:{shifts:string[];shift:string}):string[]{
  const keys=card.shifts.map(value=>String(value).trim()).filter(Boolean);
  if(keys.length)return [...new Set(keys)];
  const word=String(card.shift||'').trim();
  return word?[word]:[];
}
/** Display stored shift keys in the reader's language, without translating an owner's free text.
 *  'general' is the program's word for "no shift set", so it is never printed. */
export function classShiftText(card:{shifts?:string[];shift?:string},labels:ShiftLabels):string{
  return shiftWordsOf({shifts:card.shifts??[],shift:card.shift??''})
    .filter(word=>word!=='general').map(word=>isShiftKey(word)?labels[word]:shownShift(word)).join(', ');
}

/**
 * What a routine's shift selector offers for a class.
 *
 * A class's card reads canonical keys; a routine stores the Bangla label behind a key, because that is
 * the word the owner sees and the word routines were already written with. So the class's keys are
 * translated through the same catalog labels before they reach a routine query — and a legacy class
 * that has only a free word keeps that word exactly as it stands.
 */
export function routineShiftWords(card:{shifts:string[];shift:string},labels:readonly string[]):string[]{
  const words=shiftWordsOf(card).map(word=>{
    const at=(CLASS_SHIFT_KEYS as readonly string[]).indexOf(String(word).trim().toLowerCase());
    return at>=0?(String(labels[at]||'').trim()||word):word;
  }).filter(Boolean);
  return [...new Set(words)];
}

/**
 * F-08 · A shift word a class wore before the boxes existed, recognised as one of the three keys.
 *
 * The owner's own word is kept exactly as it stands — a class that says "প্রভাতী" is not a morning
 * class and nothing here may decide that it is. But a word that IS one of the three labels is the same
 * fact the box would have written, so the first save of such a class puts the canonical key in
 * `shifts[]` beside it. From then on the boxes are the truth and the derived label always agrees with
 * them, which is what keeps a routine query, a dues query and a card reading one class one way.
 */
export function shiftKeyOfWord(word:string,labels:readonly string[]):ClassShiftKey|undefined{
  const value=String(word||'').trim();
  if(!value)return undefined;
  const at=labels.findIndex(label=>label===value);
  return at>=0?CLASS_SHIFT_KEYS[at]:undefined;
}

/**
 * F-16 · What the fee box on a class form holds, and what the operator meant by it.
 *
 * One number cannot say both "this class is free" and "nobody has decided this class's fee yet", so the
 * form carries the flag beside the box: an empty box with the tick off is the gap, an empty box with the
 * tick on is a free class, and a number in the box is that number. Clearing a fee that was set is
 * therefore an act the operator performs — empty the box, leave the tick off — and never something a
 * half-filled submit does on its way past.
 */
export type ClassFeeState={fee:string;free:boolean};
export function feeStateOf(monthlyFee:number,feeFree:boolean):ClassFeeState{
  const amount=Number(monthlyFee);
  if(!Number.isFinite(amount)||amount<=0)return {fee:'',free:feeFree===true};
  return {fee:String(Math.round(amount)),free:false};
}
/** True when a stored class advertises no price at all — neither a number nor the word "free". */
export function feeUnset(monthlyFee:number,feeFree:boolean):boolean{
  return !(Number(monthlyFee)>0)&&feeFree!==true;
}

/** Localized words a portal screen prints for a centre class's shifts and room. */
export interface ScheduleLabels extends ShiftLabels{room:string}

/**
 * What a portal row says about when and where a centre class runs: its shifts (canonical keys or
 * stored Bangla labels translated through the catalog in the language being read; the owner's own
 * free word left as it stands), then the room. Empty when the class has neither.
 */
export function classScheduleText(
  card:{shifts?:string[];shift?:string;room?:string},
  labels:ScheduleLabels,
  bnLabels:readonly string[]=[],
):string{
  const words=shiftWordsOf({shifts:card.shifts??[],shift:card.shift??''})
    .map(word=>{
      const key=isShiftKey(word)?word:shiftKeyOfWord(word,bnLabels);
      return key?labels[key]:shownShift(word);
    })
    .filter(Boolean);
  const room=String(card.room??'').trim();
  const parts=[words.join(', '),room?`${labels.room} ${room}`:''].filter(Boolean);
  return parts.join(' · ');
}

/** One class as its card shows it. */
export interface ClassCardView{
  id:string;
  /** Both names, because a card shows the Bangla one and an edit form has to fill in both. */
  nameBn:string;nameEn:string;
  /** The name in the language being read, falling back to Bangla — a class without an English name
      still has a name. */
  name:string;
  level:string;
  /** The class's own shift word as the routine knows it, and the shifts this screen's boxes wrote. */
  shift:string;shifts:string[];
  room:string;
  academicYear:number;
  active:boolean;
  monthlyFee:number;
  /** F-16 · the sentence behind a zero: this class is deliberately free of charge. */
  feeFree:boolean;
  /** Children enrolled on this class right now — `active`, not held, not removed. */
  students:number;
  /** Class 9 and up: how many of them are in Science, Commerce and Arts. Null below class 9. */
  departments:{science:number;commerce:number;arts:number}|null;
  /** In December, on a class of next year: the students who move up into it on 1 January. */
  coming:number;
  /** Batches assigned to this class that are still running. */
  batches:number;
  teachers:string[];
  /** The same assignment as ids, because the edit form's own boxes have to open already ticked. */
  teacherIds:string[];
  /** The class's own `updatedAt`, which is what an edit posts back so a stale write is refused. */
  revision:string;
}

/** A batch an operator may assign to a class. */
export interface BatchOption{id:string;name:string;grade:string;classId:string}

/** A teacher account a class may be given. F-04 · the one editor writes the teachers too, so the board
    hands it the same list the class list has always handed its own fold. */
export interface TeacherOption{id:string;name:string}

export interface ClassBoardView{
  cards:ClassCardView[];
  batchOptions:BatchOption[];
  teacherOptions:TeacherOption[];
  /** Every class the centre holds, live ones first — the cards are all of them, in that order. */
  total:number;
}
