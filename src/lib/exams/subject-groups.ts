/**
 * Which subjects a student of a group sits. Pure and client-safe.
 *
 * The owner keeps ONE list (common + Science + Commerce + Arts). A student has a group once, and every
 * exam reads their subjects from here, so nobody picks subjects exam by exam.
 */
import {asciiDigits} from '../admin/format';

export const STUDENT_GROUPS=['science','commerce','arts'] as const;
export type StudentGroup=typeof STUDENT_GROUPS[number];
export const isStudentGroup=(value:unknown):value is StudentGroup=>STUDENT_GROUPS.includes(value as StudentGroup);
export const PLAN_PARTS=['common',...STUDENT_GROUPS] as const;
export type SubjectPlan=Record<typeof PLAN_PARTS[number],string[]>;
/** What is saved on a student: the group, and only where they differ from it. */
export interface GroupChoice{group?:string;subjectsOff?:string[];subjectsOn?:string[]}
/** `groups` on an exam's subject: only these departments sit it, whatever the list says. */
export interface NamedSubject{id:string;name:string;groups?:readonly string[]}

/* i18n-scan-allow-start: subject names as the centre writes them on an exam, and the other ways people write them. */
/** The owner's own list (December 2026). Settings can change it. */
export const DEFAULT_SUBJECT_PLAN:SubjectPlan={
  common:['বাংলা','ইংরেজি','গণিত','ICT','ধর্ম'],
  science:['পদার্থবিজ্ঞান','রসায়ন','জীববিজ্ঞান','উচ্চতর গণিত','বাংলাদেশ ও বিশ্বপরিচয়'],
  commerce:['হিসাববিজ্ঞান','ফিন্যান্স ও ব্যাংকিং','ব্যবসায় উদ্যোগ','সাধারণ বিজ্ঞান'],
  arts:['পৌরনীতি','ইতিহাস','ভূগোল','অর্থনীতি','সাধারণ বিজ্ঞান'],
};
const SAME:Record<string,string>={
  bangla:'বাংলা|bengali|bangla|bn',
  english:'ইংরেজি|ইংরেজী|english|eng',
  math:'গণিত|সাধারণ গণিত|math|maths|mathematics|general math|general mathematics',
  higher_math:'উচ্চতর গণিত|higher math|higher maths|higher mathematics|h math',
  ict:'ict|আইসিটি|তথ্য ও যোগাযোগ প্রযুক্তি|information and communication technology',
  religion:'ধর্ম|ধর্ম শিক্ষা|ধর্ম ও নৈতিক শিক্ষা|ইসলাম|ইসলাম ধর্ম|ইসলাম শিক্ষা|ইসলাম ও নৈতিক শিক্ষা|ইসলাম ধর্ম ও নৈতিক শিক্ষা|হিন্দু ধর্ম|হিন্দু ধর্ম শিক্ষা|হিন্দু ধর্ম ও নৈতিক শিক্ষা|religion|islam|islam studies|islamic studies|religion and moral education',
  physics:'পদার্থবিজ্ঞান|পদার্থ|physics|phy',
  chemistry:'রসায়ন|রসায়ন বিজ্ঞান|chemistry|chem',
  biology:'জীববিজ্ঞান|জীব|biology|bio',
  bgs:'বাংলাদেশ ও বিশ্বপরিচয়|বিজিএস|bgs|bangladesh and global studies|bangladesh global studies',
  accounting:'হিসাববিজ্ঞান|হিসাব|accounting|acc',
  finance:'ফিন্যান্স|ফিন্যান্স ও ব্যাংকিং|ফিন্যান্স ব্যাংকিং ও বিমা|ফিন্যান্স ব্যাংকিং ও বীমা|finance|finance and banking|finance banking and insurance',
  business:'ব্যবসায় উদ্যোগ|ব্যবসা উদ্যোগ|business entrepreneurship|business ent',
  science:'সাধারণ বিজ্ঞান|বিজ্ঞান|general science|science',
  civics:'পৌরনীতি|পৌরনীতি ও নাগরিকতা|পৌরনীতি ও সুশাসন|civics|civics and citizenship|civics and good governance',
  history:'ইতিহাস|বাংলাদেশের ইতিহাস ও বিশ্বসভ্যতা|history|history of bangladesh and world civilization',
  geography:'ভূগোল|ভূগোল ও পরিবেশ|geography|geography and environment',
  economics:'অর্থনীতি|economics|eco',
};
/** Words that say WHICH paper or sheet it is, never which subject. */
const PAPER=/^(?:\d+(?:st|nd|rd|th|ম|য়|য়)?|paper|part|first|second|i|ii|mcq|cq|and|[\d]*(?:ম|য়|য়)?পত্র|প্রথম|দ্বিতীয়|দ্বিতীয়|সৃজনশীল|ও|এবং)$/;
/* i18n-scan-allow-end */

const plain=(name:string):string=>asciiDigits(String(name||'')).normalize('NFC').toLowerCase()
  .split(/[^\p{L}\p{M}\p{N}]+/u).filter(word=>word&&!PAPER.test(word)).join('');
const KEYS=new Map(Object.entries(SAME).flatMap(([key,words])=>words.split('|').map(word=>[plain(word),key] as const)));
/** Two names with one key are one subject: "Physics 1st Paper" and "পদার্থ বিজ্ঞান ২য় পত্র". */
export function subjectKey(name:string):string{
  const word=plain(name);
  return KEYS.get(word)||word||String(name||'').trim().toLowerCase();
}
const keysOf=(names:readonly string[]=[])=>new Set(names.map(subjectKey));

/** Every subject the list knows, each once: the common ones first. */
export function planSubjects(plan:SubjectPlan):string[]{
  const seen=new Set<string>();
  return PLAN_PARTS.flatMap(part=>plan[part]).filter(name=>{const key=subjectKey(name);return !seen.has(key)&&!!seen.add(key)});
}

/** Does this student sit this subject? A subject the list does not know is for everybody, as before. */
export function takesSubject(plan:SubjectPlan,person:GroupChoice):(name:string,groups?:readonly string[])=>boolean{
  const mine=keysOf([...plan.common,...plan[person.group as StudentGroup]]),known=keysOf(planSubjects(plan)),
    off=keysOf(person.subjectsOff),on=keysOf(person.subjectsOn);
  return (name,groups)=>{const key=subjectKey(name);return on.has(key)||!off.has(key)&&(groups?.length?groups.includes(person.group||''):mine.has(key)||!known.has(key))};
}

/** The group half of a saved student form. undefined when the form did not ask, so nothing is written. */
export function groupFromForm(form:FormData,plan:SubjectPlan,before?:GroupChoice|null):Required<GroupChoice>|undefined{
  if(!form.has('group'))return undefined;
  const group=String(form.get('group'));
  if(!isStudentGroup(group))return {group:'',subjectsOff:[],subjectsOn:[]};
  const person=before?.group===group?before:{group};
  if(!form.has('groupSubjects'))return {group,subjectsOff:person.subjectsOff||[],subjectsOn:person.subjectsOn||[]};
  const taken=form.getAll('groupSubject').map(String);
  return {group,...rememberChoice(plan,person,planSubjects(plan).map(name=>({name,taken:taken.includes(name)})))};
}

/** This student's subjects in one exam, or undefined when they have no group and the old rule decides. */
export function groupSubjectIds(plan:SubjectPlan,person:GroupChoice|null|undefined,subjects:readonly NamedSubject[]):string[]|undefined{
  if(!person||!isStudentGroup(person.group))return undefined;
  const takes=takesSubject(plan,person);
  return subjects.filter(subject=>takes(subject.name,subject.groups)).map(subject=>subject.id);
}

/** Remember a hand choice: what the ticks say differently from the group, for the subjects that were on the screen. */
export function rememberChoice(plan:SubjectPlan,person:GroupChoice,shown:readonly {name:string;taken:boolean}[]):{subjectsOff:string[];subjectsOn:string[]}{
  const usual=takesSubject(plan,{group:person.group}),seen=keysOf(shown.map(row=>row.name));
  const taken=keysOf(shown.filter(row=>row.taken).map(row=>row.name)); // two papers of one subject are one choice
  const once=(names:string[])=>[...new Map(names.map(name=>[subjectKey(name),name])).values()];
  const kept=(names:string[]=[])=>names.filter(name=>!seen.has(subjectKey(name)));
  return {
    subjectsOff:once([...kept(person.subjectsOff),...shown.filter(row=>!taken.has(subjectKey(row.name))&&usual(row.name)).map(row=>row.name)]),
    subjectsOn:once([...kept(person.subjectsOn),...shown.filter(row=>taken.has(subjectKey(row.name))&&!usual(row.name)).map(row=>row.name)]),
  };
}

/** Subjects of an exam the list does not know, so everybody is given them. */
export const unlistedSubjects=(plan:SubjectPlan,names:readonly string[]):string[]=>{
  const known=keysOf(planSubjects(plan));return names.filter(name=>!known.has(subjectKey(name)));
};
/** True when a group would change who sits this exam: only then is a missing group worth a word. */
export const groupMatters=(plan:SubjectPlan,names:readonly string[]):boolean=>{
  const common=keysOf(plan.common),known=keysOf(planSubjects(plan));
  return names.some(name=>known.has(subjectKey(name))&&!common.has(subjectKey(name)));
};

export const PLAN_LIMIT=30;
/** A list typed one subject per line. null when a part is empty, too long, or a name is too long. */
export function readPlan(raw:Record<string,unknown>):SubjectPlan|null{
  const plan={} as SubjectPlan;
  for(const part of PLAN_PARTS){
    const seen=new Set<string>();
    const names=String(raw[part]??'').split(/[\n,;]+/).map(name=>name.trim().replace(/\s+/g,' ')).filter(name=>{
      if(!name)return false;const key=subjectKey(name);return !seen.has(key)&&!!seen.add(key)});
    if(!names.length||names.length>PLAN_LIMIT||names.some(name=>name.length>100))return null;
    plan[part]=names;
  }
  return plan;
}
