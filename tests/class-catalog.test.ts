import assert from 'node:assert/strict';
import {inClassOrder,shiftInName,isPlainClass,isPlainName,placeOf,batchesFor,namesClash,classKeyOf,classKeyOfGroup,cohortOf,examBatches,gradeOfKey,matchClasses} from '../src/lib/classes/class-catalog';
import {currentClasses} from '../src/lib/classes/class-list';
import {normalizeClassLabel} from '../src/lib/leads/lead-class';
const dec=new Date('2026-12-22T06:00:00Z'),jan=new Date('2027-01-05T06:00:00Z');
const same:Record<string,string|null>={'9':'c9','৯':'c9','Class 9':'c9','Class 11 (XI)':'c11','XII':'c12','Class 9 BS':'c9','Class 9 Science':'c9','নবম শ্রেণি':'c9','পঞ্চম':'c5','অষ্টম শ্রেণি':'c8','ক্লাস ৭':'c7',
 'New 9':'c9','SSC 2027':'ssc-2027','SSC 27':'ssc-2027','SSC Batch 2027':'ssc-2027','এসএসসি ২০২৭ (বিজ্ঞান বিভাগ) সন্ধ্যা':'ssc-2027','HSC-2028':'hsc-2028','Old 10':'special:old 10','SSC Model Test':'special:ssc model test','Class 6 & 8':null,'KG':null,'':null,'Class 19':null};
for(const [text,key] of Object.entries(same))assert.equal(classKeyOf(text,dec),key,`${text} -> ${classKeyOf(text,dec)}`);
assert.equal(classKeyOf('SSC 2027',dec),classKeyOf('SSC 2027',jan),'New Year never changes which batch SSC 2027 is');
const groups=[{id:'a',name:{bn:'এসএসসি ২০২৭',en:'SSC 2027'},level:'SSC'},{id:'b',name:{bn:'নবম শ্রেণি',en:'Class 9'},level:'Class 9'},{id:'c',name:{bn:'অষ্টম শ্রেণি',en:'Class 8'}}];
assert.equal(classKeyOfGroup(groups[0],dec),'ssc-2027');
assert.deepEqual(matchClasses('SSC 2027',groups,dec).map(g=>g.id),['a']);
assert.deepEqual(matchClasses('SSC 2027',groups,jan).map(g=>g.id),['a']);
assert.deepEqual(matchClasses('9',groups,dec).map(g=>g.id),['b']);
assert.deepEqual(matchClasses('Class 6 & 8',groups,dec),[]);
assert.deepEqual(examBatches(dec).map(b=>b.value),['SSC 2026','SSC 2027','SSC 2028','HSC 2026','HSC 2027','HSC 2028']);
assert.equal(examBatches(jan)[0].value,'SSC 2027');
assert.equal(normalizeClassLabel('Class 11 (XI)',dec).classGroup,11);assert.equal(normalizeClassLabel('11 (X)',dec).classGroup,null);
// The owner's year rule: SSC 2027 is class 10 in 2026. In 2027 the old class 9 is class 10 (SSC 2028).
const grade=(label:string,now:Date)=>normalizeClassLabel(label,now).classGroup;
assert.deepEqual([grade('SSC 2027',dec),grade('SSC 2028',dec),grade('HSC 2027',dec),grade('HSC 2028',dec)],[10,9,12,11]);
assert.deepEqual([grade('SSC 2027',jan),grade('SSC 2028',jan),grade('SSC 2029',jan)],[10,10,9]);
assert.deepEqual([cohortOf('c10',2026),cohortOf('c9',2026),cohortOf('c10',2027),cohortOf('c12',2026),cohortOf('c8',2026)],['ssc-2027','ssc-2028','ssc-2028','hsc-2027','c8']);
assert.deepEqual([gradeOfKey('c8',2026),gradeOfKey('ssc-2027',2026),gradeOfKey('ssc-2027',2027),gradeOfKey('ssc-2025',2026),gradeOfKey('special:old 10',2026),gradeOfKey(null,2026)],[8,10,10,null,null,null]);
const year=[{id:'ten26',name:{bn:'দশম শ্রেণি',en:'Class 10'},year:2026},{id:'ten27',name:{bn:'দশম শ্রেণি',en:'Class 10'},year:2027},{id:'ssc27',name:{bn:'এসএসসি ২০২৭',en:'SSC 2027'},year:2027},{id:'eight',name:{bn:'অষ্টম শ্রেণি',en:'Class 8'},year:2026}];
// Next year's classes are there from December, so the class that runs NOW is the one a visitor joins.
assert.deepEqual(matchClasses('SSC 2027',year,dec).map(g=>g.id),['ten26'],'the running year wins');
assert.deepEqual(matchClasses('SSC 2027',year,jan).map(g=>g.id),['ssc27'],'and after New Year it is the SSC batch');
assert.deepEqual(matchClasses('SSC 2027',[year[2]],dec).map(g=>g.id),['ssc27'],'next year is still found when this year has none');
assert.deepEqual(matchClasses('SSC 2027',[year[0],{...year[0],id:'b'}],dec).length,2,'two in one year: staff choose');
assert.deepEqual([namesClash({bn:'নবম শ্রেণি',en:'Class 10'}),namesClash({bn:'নবম শ্রেণি',en:'Class 9'}),namesClash({bn:'নবম শ্রেণি',en:''}),namesClash({bn:'বিশেষ',en:'Class 9'})],[true,false,false,false]);
// The batch boxes of one class: its own, and the free ones that name it. Never another class's batch.
const batch=(id:string,grade:string,classId='')=>({id,grade,classId,name:id});
const boxes=[batch('own','9','eight'),batch('free8','Class 8'),batch('free9','9'),batch('taken8','8','other'),batch('spoken','Spoken')];
const offer=(id:string,key:string|null)=>{const {mine,others}=batchesFor({id,key,year:2026},boxes);return [mine.map(b=>b.id),others.map(b=>b.id)]};
assert.deepEqual(offer('eight','c8'),[['own','free8'],['spoken']],'its own batch always shows, so saving cannot drop it unseen');
assert.deepEqual(offer('nine','c9'),[['free9'],['spoken']]);
assert.deepEqual(offer('custom',null),[['spoken'],['free8','free9']]);
assert.deepEqual(batchesFor({id:'x',key:'c10',year:2026},[batch('ssc','SSC 2027')]).mine.length,1,'SSC 2027 is Class 10 of 2026');
assert.deepEqual(matchClasses('SSC 2027',[year[0],year[1]],dec).map(g=>g.id),['ten26'],'never the 2027 class 10, those are SSC 2028');
assert.deepEqual(matchClasses('SSC 2028',year,jan).map(g=>g.id),['ten27']);
assert.deepEqual(matchClasses('8',year,dec).map(g=>g.id),['eight']);
assert.deepEqual(examBatches(dec).map(row=>row.grade),[null,10,9,null,12,11]);
// One class, one line: what counts as the same class, and in which order every list shows them.
assert.deepEqual(['চতুর্থ শ্রেণি','Class 4','৪র্থ শ্রেণি','IX','SSC 2027','এসএসসি ২০২৭','SSC Model Test','নবম'].map(isPlainName),Array(8).fill(true));
assert.deepEqual(['নবম ক','Class 9 A','Class 9 (Girls)','SSC 2027 Special','Spoken',''].map(isPlainName),Array(6).fill(false),'a section or a special batch is never joined');
assert.deepEqual([isPlainClass({name:{bn:'নবম শ্রেণি',en:'Class 9 A'}}),isPlainClass({name:{bn:'নবম শ্রেণি'}})],[false,true]);
const listed=[['একাদশ শ্রেণি','Class 11',2026],['নবম শ্রেণি','Class 10',2026],['স্পোকেন','Spoken',2026],['এসএসসি ২০২৭','SSC 2027',2026],['প্রথম শ্রেণি','Class 1',2027],['নবম শ্রেণি','Class 9',2027]].map(([bn,en,year])=>({id:`${en}${year}`,name:{bn:String(bn),en:String(en)},year:Number(year)}));
assert.equal(placeOf(listed[1]),'c9','the Bangla name is what everybody reads, so it decides');
assert.deepEqual(inClassOrder(listed,row=>row).map(row=>row.id),['Class 12027','Class 92027','Class 102026','SSC 20272026','Class 112026','Spoken2026']);
/* A shift in the name is not another class (owner, 2026-12-28). */
assert.deepEqual(['চতুর্থ শ্রেণি (দুপুর)','চতুর্থ শ্রেণি - সকাল শিফট','Class 4 Morning','Class 9 (Day Shift)','SSC 2027 Night'].map(isPlainName),Array(5).fill(true));
assert.deepEqual(['চতুর্থ শ্রেণি (দুপুর)','Class 4 Morning','Class 9 (Day Shift)'].map(name=>classKeyOf(name)),['c4','c4','c9']);
assert.deepEqual(['চতুর্থ শ্রেণি (দুপুর)','Class 4 Evening','চতুর্থ শ্রেণি','Class 4 Holiday'].map(shiftInName),[1,2,-1,-1]);
assert.equal(isPlainName('Class 9 (Girls) Day'),false,'a section stays a section');
const board=[{id:'now',academicYear:2027,active:true},{id:'closed',academicYear:2027,active:false},{id:'left',academicYear:2026,active:true},{id:'gone',academicYear:2026,active:false}];
assert.deepEqual(currentClasses(board,2027).shown.map(c=>c.id),['now','closed','left'],'a closed class of a past year leaves the board; one that still runs stays');
assert.deepEqual(currentClasses(board,2027).old.map(c=>c.id),['gone']);
console.log('class catalog ok');
