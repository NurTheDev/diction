/**
 * The WhatsApp group of a class, or of each of its shifts. WhatsApp lets no website open a group and add people to it, so the site does
 * everything around that step: it lists the numbers, says which are known to have WhatsApp, writes one
 * contacts file for the phone, and keeps the group's invite link so new families can join by themselves.
 */
import {isStudentGroup,type StudentGroup} from '../exams/subject-groups';
import {isShiftKey,shiftLabelsOf,shownShift,type ShiftLabels} from './class-shared';

export type WhatsappState='yes'|'no'|'unknown';
export type WhatsappWho='student'|'guardian'|'other';
export interface ClassNumber{number:string;name:string;who:WhatsappWho;state:WhatsappState}
export interface ClassPerson{name:string;studentPhone?:string;guardianPhone?:string;altPhone?:string;hasWhatsapp?:string[];noWhatsapp?:string[]}

/** The group's own link in one plain form, or null when the text is not a WhatsApp group link. */
export function groupInvite(value:unknown):string|null{
  const found=/^(?:https?:\/\/)?chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9]{10,40})\/?(?:\?\S*)?$/.exec(String(value??'').trim());
  return found?`https://chat.whatsapp.com/${found[1]}`:null;
}

/** Every number of a class once, students before guardians. What the desk marked by hand wins over what a visitor record says. */
export function classNumbers(people:readonly ClassPerson[],known:ReadonlySet<string>):ClassNumber[]{
  const seen=new Map<string,ClassNumber>(),yes=new Set(people.flatMap(person=>person.hasWhatsapp||[])),no=new Set(people.flatMap(person=>person.noWhatsapp||[]));
  for(const [field,who] of [['studentPhone','student'],['guardianPhone','guardian'],['altPhone','other']] as const){
    for(const person of people){
      const number=person[field];
      if(!number)continue;
      const before=seen.get(number);
      // Brothers and sisters share a number: one contact with both names.
      if(before){if(!before.name.split(', ').includes(person.name))before.name+=`, ${person.name}`;continue}
      seen.set(number,{number,name:person.name,who,state:yes.has(number)?'yes':no.has(number)?'no':known.has(number)?'yes':'unknown'});
    }
  }
  return [...seen.values()];
}

/** What is saved of one group. `shift` '' is the whole class, no `group` is every department together. */
export interface WhatsappEntry{shift:string;group?:StudentGroup;name?:string;link?:string;/** Numbers the link was sent to; a new link starts again. */invited?:string[]}
export type GroupLinks={whatsappLink?:string;whatsappShifts?:WhatsappEntry[];whatsappByGroup?:boolean};
export type WhatsappLabels=ShiftLabels&Record<StudentGroup,string>;
/** From the `classAdmin` and `exams.groups` texts. */
export const whatsappLabels=(shifts:Parameters<typeof shiftLabelsOf>[0],departments:(key:StudentGroup)=>string):WhatsappLabels=>
  ({...shiftLabelsOf(shifts),science:departments('science'),commerce:departments('commerce'),arts:departments('arts')});
export const isEntry=(entry:WhatsappEntry,shift:string,group:string):boolean=>entry.shift===shift&&(entry.group||'')===group;
export const entryOf=(row:GroupLinks,shift:string,group=''):WhatsappEntry|undefined=>row.whatsappShifts?.find(entry=>isEntry(entry,shift,group));
/** The group these students use: their own, else the one of the shift, else the one of the whole class. */
export const groupLinkOf=(row:GroupLinks,shift:string,group=''):string|null=>
  groupInvite([[shift,group],[shift,''],['','']].map(([a,b])=>entryOf(row,a,b)?.link).find(Boolean)||row.whatsappLink);
/** Which saved group holds the link these students use: their own, else the shift's, else the whole class's. */
export const linkHolder=(row:GroupLinks,shift:string,group=''):[string,string]=>
  ([[shift,group],[shift,'']] as [string,string][]).find(([a,b])=>entryOf(row,a,b)?.link)||['',''];
/** "Class 9, Science (Morning)": says exactly whose group it is. */
export const groupLabel=(name:string,shift:string,group:string,labels:WhatsappLabels):string=>
  `${name}${isStudentGroup(group)?`, ${labels[group]}`:''}${shift?` (${isShiftKey(shift)?labels[shift]:shownShift(shift)})`:''}`;

const SHIFT_LETTER:Record<string,string>={morning:'M',day:'D',evening:'E',night:'N'};
const DEPARTMENT:Record<StudentGroup,string>={science:'SCI',commerce:'COM',arts:'ART'};
/** The word every contact of the group starts with, so one search in WhatsApp finds them all: DCC-8-M-27, DCC-9-SCI-M-27. */
export const contactPrefix=(badge:string,year:number,shift='',group=''):string=>
  ['DCC',badge,isStudentGroup(group)&&DEPARTMENT[group],shift&&(SHIFT_LETTER[shift]||shift),String(year).slice(-2)].filter(Boolean).join('-').replace(/\s+/g,'-');

const vcardText=(value:string):string=>value.replace(/[\r\n]+/g,' ').replace(/([\\;,])/g,'\\$1');
/** One contacts file for the phone, each number once: a father with children in two groups wears both search words. A number marked "no WhatsApp" is left out. */
export function contactsFile(groups:readonly {prefix:string;rows:readonly ClassNumber[]}[],words:Record<WhatsappWho,string>):string{
  const people=new Map<string,{prefixes:Set<string>;names:Set<string>;who:WhatsappWho}>();
  for(const {prefix,rows} of groups)for(const row of rows){
    if(row.state==='no')continue;
    const person=people.get(row.number)||{prefixes:new Set(),names:new Set(),who:row.who};
    person.prefixes.add(prefix);row.name.split(', ').forEach(name=>person.names.add(name));
    people.set(row.number,person);
  }
  return [...people].map(([number,person])=>{
    const name=vcardText(`${[...person.prefixes].join(' ')} ${[...person.names].join(', ')} (${words[person.who]})`);
    return `BEGIN:VCARD\r\nVERSION:3.0\r\nN:;${name};;;\r\nFN:${name}\r\nTEL;TYPE=CELL:+88${number}\r\nEND:VCARD\r\n`;
  }).join('');
}

/** This year, and from December also the next one: that is then the year the groups are made for. */
export function readWhatsappYear(asked:string|undefined,today:{year:number;month:number}):number{
  const years=today.month===12?[today.year+1,today.year]:[today.year];
  return years.find(year=>String(year)===asked)??years[0];
}

/** One person's chat with the text written. The number need not be saved. On a computer WhatsApp Web opens the chat at once; wa.me would ask first. */
export const whatsappChat=(number:string,text:string,computer:boolean):string=>
  `${computer?'https://web.whatsapp.com/send?phone=':'https://wa.me/'}88${number}${computer?'&':'?'}text=${encodeURIComponent(text)}`;
/** Opens WhatsApp with the text written, and lets the person pick the chats. */
export const whatsappShare=(text:string):string=>`https://wa.me/?text=${encodeURIComponent(text)}`;
