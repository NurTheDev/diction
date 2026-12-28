import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {NextIntlClientProvider} from 'next-intl';
import {ClassSelect} from '../src/components/admin/class-select';
import {classLabelText} from '../src/lib/classes/class-text';
import en from '../src/messages/en.json';
import bn from '../src/messages/bn.json';

const at=new Date('2026-12-22T06:00:00Z');
const t=(catalog:typeof en)=>(key:string,params?:Record<string,string>)=>{
  const parts=key.split('.');
  let value:unknown=catalog.leads;
  for(const part of parts)value=(value as Record<string,unknown>)[part];
  assert.equal(typeof value,'string',`translated ${key}`);
  return (value as string).replace(/\{(\w+)\}/g,(_,field:string)=>params?.[field]||'');
};
assert.equal(classLabelText('8',t(en),'en','en',at),'Class 8');
assert.equal(classLabelText('8',t(bn),'bn','bn',at),'শ্রেণি ৮');
assert.equal(classLabelText('SSC 2027',t(en),'en','en',at),'SSC 2027 (now Class 10)');
assert.equal(classLabelText('HSC 2028',t(bn),'bn','bn',at),'এইচএসসি ২০২৮ (এখন শ্রেণি ১১)');
assert.equal(classLabelText('SSC 2026',t(en),'en','en',at),'SSC 2026 (exam year)');
assert.equal(classLabelText('Old 10',t(en),'en','en',at),'Old 10');
assert.equal(classLabelText('SSC 2025',t(en),'en','en',at),'SSC 2025');
// One line per class: Class 9 and SSC 2028 are the same students, so the picker never offers both.
const options=(value:string)=>[...renderToStaticMarkup(createElement(NextIntlClientProvider,{locale:'en',messages:en,timeZone:'Asia/Dhaka'} as never,
  createElement(ClassSelect,{value,onChange:()=>{},digits:'en',language:'en',now:at}))).matchAll(/<option value="([^"]*)"[^>]*>([^<]*)</g)].map(([,saved,text])=>[saved,text]);
const fresh=options('');
assert.deepEqual(fresh.filter(([,text])=>/SSC 20|HSC 20/.test(text)),[['9','Class 9 (SSC 2028)'],['10','Class 10 (SSC 2027)'],['11','Class 11 (HSC 2028)'],['12','Class 12 (HSC 2027)']]);
assert.equal(options('SSC 2028').length,fresh.length,'a visitor saved as SSC 2028 adds no second line');
assert.deepEqual(options('SSC 2028').find(([,text])=>text.startsWith('Class 9')),['SSC 2028','Class 9 (SSC 2028)'],'and keeps its saved words');
assert.ok(options('SSC 2025').some(([saved])=>saved==='SSC 2025'),'a batch that is over stays selectable on its own row');
const ui=readFileSync('src/components/admin/class-select.tsx','utf8');
assert.deepEqual(fresh.slice(-3).map(([saved])=>saved),['SSC Model Test','HSC Model Test','__custom__'],'New 9, Old 10, New 10 and Old HSC are the classes above');
assert.equal(fresh.length,13,'choose, Class 4-12, two Model Test batches, other');
for(const [saved,line] of [['New 9','Class 9 (SSC 2028)'],['Old 10','Class 10 (SSC 2027)'],['Old HSC','Class 12 (HSC 2027)'],['SSC 2026','SSC Model Test']]){
  assert.equal(options(saved).length,fresh.length,`${saved} adds no line`);
  assert.deepEqual(options(saved).find(([value])=>value===saved),[saved,line]);
}
assert.deepEqual(options('Play group')[1],['Play group','Play group'],'a class typed by hand stays selectable');
assert.ok(ui.includes('maxLength={60}'),'custom names are limited to 60 characters');
assert.ok(ui.includes('name={typing?undefined:name}'),'the select and custom input never submit two class labels');
console.log('Class label picker keeps old and custom values, and labels regular/exam batches in both languages.');
