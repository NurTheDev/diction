/**
 * A class's WhatsApp group. WhatsApp lets no website open a group and add people to it, so the site does
 * everything around that step: it lists the numbers, says which are known to have WhatsApp, writes one
 * contacts file for the phone, and keeps the group's invite link so new families can join by themselves.
 */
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

/** The word every contact of the class starts with, so one search in WhatsApp finds them all: DCC-8-27. */
export const contactPrefix=(badge:string,year:number):string=>`DCC-${badge.replace(/\s+/g,'-')}-${String(year).slice(-2)}`;

const vcardText=(value:string):string=>value.replace(/[\r\n]+/g,' ').replace(/([\\;,])/g,'\\$1');
/** One contacts file for the phone. A number marked "no WhatsApp" is left out. */
export function contactsFile(rows:readonly ClassNumber[],prefix:string,words:Record<WhatsappWho,string>):string{
  return rows.filter(row=>row.state!=='no').map(row=>{
    const name=vcardText(`${prefix} ${row.name} (${words[row.who]})`);
    return `BEGIN:VCARD\r\nVERSION:3.0\r\nN:;${name};;;\r\nFN:${name}\r\nTEL;TYPE=CELL:+88${row.number}\r\nEND:VCARD\r\n`;
  }).join('');
}
