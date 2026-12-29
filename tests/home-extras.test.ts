/** The front page's class times and question of the day. No database. Run: npm run test:home */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {usualTime} from '@/lib/routine/usual-time';
import {QUIZ_LETTERS,QUIZ_LEVELS,QUIZ_RIGHT,nextStreak,quizDay} from '@/lib/content/home-quiz';
import {usualCards} from '@/lib/content/home-cards';
import {admissionCardYear,admissionYear,nearEvents,nextYearEvent} from '@/lib/content/home-season';
import {homeCardsSchema} from '@/schemas/home-cards';

const day=(...times:string[])=>({dayType:'class',periods:times.map(time=>{const [start,end]=time.split('-');return {start,end}})});
const three=day('07:00-07:50','07:50-08:40','08:40-09:30');
assert.deepEqual(usualTime([three,three,day('08:40-09:30','07:50-08:40')]),{start:'07:00',end:'09:30',days:3},'the time most days share');
assert.deepEqual(usualTime([day('16:00-16:50','15:10-16:00')]),{start:'15:10',end:'16:50',days:1},'whatever order the periods are saved in');
assert.equal(usualTime([{...three,dayType:'exam'},{...three,dayType:'off'},day()]),null,'an exam day, a day off and an empty day are no class');
assert.deepEqual(usualTime([{periods:[{start:'07:00',end:'07:50',deletedAt:new Date()},{start:'08:00',end:'08:50',deletedAt:null}]}]),{start:'08:00',end:'08:50',days:1},'a deleted period is not a class; a day saved before day types is one');

for(const language of ['bn','en']){
  const quiz=JSON.parse(readFileSync(`src/messages/${language}.json`,'utf8')).homeStart.quiz;
  QUIZ_RIGHT.forEach((right,i)=>{
    const item=quiz[`q${i+1}`],options=QUIZ_LETTERS.map(letter=>item[letter]);
    assert.ok(item.ask&&item.why&&options.every(Boolean),`${language} question ${i+1} is whole`);
    assert.equal(new Set(options).size,4,`${language} question ${i+1} has four different answers`);
    // The reason under the answer names the right one, except where it is a sentence about it.
    if(![5,6].includes(i))assert.ok(item.why.toLowerCase().includes(String(item[right]).toLowerCase().split(' ').at(-1)!),`${language} question ${i+1}: the marked answer fits its reason`);
  });
  assert.equal(quiz[`q${QUIZ_RIGHT.length+1}`],undefined,'every question has its answer marked');
}
assert.deepEqual(Object.values(QUIZ_LEVELS).flat().sort((a,b)=>a-b),QUIZ_RIGHT.map((_,i)=>i+1),'every question is asked in exactly one class group');
assert.equal(quizDay(new Date('2026-12-28T18:00:00Z')),quizDay(new Date('2026-12-28T17:59:00Z'))+1,'it changes at midnight in Dhaka');
assert.deepEqual(nextStreak(null,10),{day:10,days:1});
assert.deepEqual(nextStreak({day:9,days:4},10),{day:10,days:5},'the next day grows it');
assert.deepEqual(nextStreak({day:10,days:5},10),{day:10,days:5},'a second answer on the same day does not');
assert.deepEqual(nextStreak({day:8,days:5},10),{day:10,days:1},'a missed day starts again');

const days={ssc:'2027-03-14',hsc:''},left=(at:string,dates=days)=>nearEvents(usualCards(dates).events,new Date(at)).map(({title,left})=>[title.en,left]);
assert.deepEqual(left('2026-12-29T06:00:00Z'),[['SSC 2027',75]]);
assert.deepEqual(left('2027-03-12T18:00:00Z'),[['SSC 2027',1]],'the day is a Dhaka day');
assert.deepEqual(left('2027-03-13T18:00:00Z'),[['SSC 2027',0]],'on the day itself it says today');
assert.deepEqual(left('2027-03-14T18:00:00Z'),[],'the day after it is gone');
assert.deepEqual(left('2027-03-01T06:00:00Z',{ssc:'2028-03-14',hsc:'2027-06-06'}),[['HSC 2027',97]],'the near one only; more than a year away waits');
assert.deepEqual(left('2027-03-01T06:00:00Z',{ssc:'',hsc:''}),[]);
const [ssc]=usualCards(days).events,own=(day:string,on=true)=>({...ssc,title:{bn:day,en:''},day,on}),now=new Date('2026-12-29T06:00:00Z');
assert.deepEqual(nearEvents([own('2027-02-01'),own('2027-01-01',false),own('2027-01-05'),own('2027-03-01')],now).map(row=>row.day),['2027-01-05','2027-02-01'],'the two nearest that are on');
const later=nextYearEvent(ssc);assert.deepEqual([later.day,later.title.en,later.title.bn.at(-1)],['2028-03-14','SSC 2028',ssc.title.bn.at(-1)==='৭'?'৮':'?']); // i18n-scan-allow
assert.equal(nextYearEvent(own('2028-02-29')).day,'2029-02-28');
assert.deepEqual((['auto','on','off'] as const).map(show=>admissionCardYear(show,new Date('2027-06-10T06:00:00Z'))),[null,2027,null],'the owner can show it out of season');
const cards=usualCards(days),link=(value:string)=>homeCardsSchema.safeParse({...cards,events:[{...ssc,link:value}]}).success;
assert.ok(homeCardsSchema.safeParse(cards).success);
assert.deepEqual(['','/courses?grade=x','https://facebook.com/x','//evil.test','/\\\\evil.test','javascript:alert(1)','http://plain.test'].map(link),[true,true,true,false,false,false,false]);
assert.ok(!homeCardsSchema.safeParse({...cards,events:[{...ssc,day:'2027-02-30'}]}).success);
assert.deepEqual(['2026-10-31T17:59:00Z','2026-10-31T18:00:00Z','2027-02-28T17:59:00Z','2027-02-28T18:00:00Z'].map(at=>admissionYear(new Date(at))),[null,2027,2027,null],'November to February');
console.log('Front page extras: the usual time of a class, whole questions for three class groups, days in a row, exam countdown, admission season.');
